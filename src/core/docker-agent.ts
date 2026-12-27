import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { z } from 'zod'
import type { AgentAdapter, AgentRunOutput } from './adapter'
import { BASELINE_GIT_DIR, prepareWorkspace } from './workspace'

const exec = promisify(execFile)

/** Covers preparing the files, downloading the image and filling the container. */
const SETUP_LIMIT_MINUTES = 10

const COLLECT_LIMIT_MINUTES = 5

const GIT_IMAGE = 'alpine/git:2.56.1'

/**
 * Prints the changes since the baseline. Uses our own copy of the baseline's git folder, because the
 * agent may have committed to, or damaged, the one in /workspace. Git folders in /workspace are
 * deleted first, because git would leave out the files of a repository inside another one.
 * The image's volumes are shared too, so nothing here may depend on what the agent left in them.
 */
const DIFF_SCRIPT = `export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null &&
export GIT_DIR="$(mktemp -d)" GIT_WORK_TREE=/workspace &&
cp -r /baseline/. "$GIT_DIR" &&
find /workspace -name .git -prune -exec rm -rf {} + &&
git read-tree HEAD && git add --all /workspace && git diff --cached --binary HEAD`

const optionsSchema = z.strictObject({
  image: z.string().regex(/^[^-\s]\S*$/, 'Must be an image name'),
  command: z.array(z.string()).min(1)
})

/**
 * Runs `options.command` in a fresh `options.image` container that holds the task's repository in
 * /workspace and its details in /agentbench. Returns the changes made to /workspace as a patch, then
 * removes the container.
 */
export const dockerAgent: AgentAdapter = {
  id: 'docker',
  kind: 'real',
  async run(input) {
    const { image, command } = optionsSchema.parse(input.competitor.options)
    const name = `agentbench-${randomUUID()}`
    const diffName = `${name}-diff`
    const dir = await mkdtemp(join(tmpdir(), 'agentbench-'))
    // SIGKILL: the docker CLI forwards SIGTERM to the container, which may ignore it.
    const setup = {
      signal: AbortSignal.timeout(SETUP_LIMIT_MINUTES * 60_000),
      killSignal: 'SIGKILL' as const
    }
    let containersMayExist = false
    let output: AgentRunOutput
    try {
      const files = await prepareWorkspace(input, dir, setup.signal)
      containersMayExist = true
      // An empty volume hides anything the image has in /workspace, which `docker cp` would keep.
      const mount = 'type=volume,dst=/workspace,volume-nocopy'
      const workspace = ['--mount', mount, '--workdir', '/workspace']
      await exec(
        'docker',
        ['create', '--quiet', '--name', name, ...workspace, image, ...command],
        setup
      )
      // Created before the agent runs, so a missing image can't cost us its changes.
      const baseline = `type=bind,src=${join(dir, BASELINE_GIT_DIR)},dst=/baseline,readonly`
      const mounts = ['--volumes-from', name, '--mount', baseline]
      await exec(
        'docker',
        [
          ...['create', '--quiet', '--name', diffName, ...mounts],
          ...['--entrypoint', 'sh', GIT_IMAGE, '-c', DIFF_SCRIPT]
        ],
        setup
      )
      // --archive gives the files to the image's user, who may not be root.
      const copy = exec('docker', ['cp', '--archive', '-', `${name}:/`], setup)
      const sendError = pipeline(files, copy.child.stdin!).then(
        () => null,
        (err: Error) => err
      )
      // If both fail, docker's own message explains why.
      await copy
      const err = await sendError
      if (err) throw err
      output = await runContainer(name, input.limits.timeoutSeconds)
      try {
        output.patch = await collectPatch(name, diffName)
      } catch (err) {
        const problem = `Could not collect the changes: ${(err as Error).message}`
        output.status = 'failed'
        output.error = output.error ? `${output.error}\n${problem}` : problem
      }
    } catch (err) {
      const reason = setup.signal.aborted
        ? `exceeded ${SETUP_LIMIT_MINUTES} minutes`
        : (err as Error).message
      output = { status: 'failed', logs: [], error: `Setup failed: ${reason}` }
    }

    const errors = output.error ? [output.error] : []
    if (containersMayExist) {
      await exec('docker', ['rm', '--force', '--volumes', diffName, name], {
        timeout: 30_000,
        killSignal: 'SIGKILL'
      }).catch((err: Error) => errors.push(`Container cleanup failed for ${name}: ${err.message}`))
    }
    // Retries: on Windows a process that was just stopped can hold its files for a moment.
    await rm(dir, { recursive: true, force: true, maxRetries: 10 }).catch((err: Error) =>
      errors.push(`Temporary file cleanup failed for ${dir}: ${err.message}`)
    )
    return errors.length ? { ...output, error: errors.join('\n') } : output
  }
}

/** Starts the prepared container, waits for its command and returns the output. */
async function runContainer(name: string, timeoutSeconds: number): Promise<AgentRunOutput> {
  const toLogs = (...streams: string[]): string[] =>
    streams.flatMap((stream) => stream.split(/\r?\n/)).filter(Boolean)
  try {
    const { stdout, stderr } = await exec('docker', ['start', '--attach', name], {
      timeout: timeoutSeconds * 1000,
      killSignal: 'SIGKILL',
      maxBuffer: 10 * 1024 ** 2
    })
    return { status: 'succeeded', logs: toLogs(stdout, stderr) }
  } catch (e) {
    const err = e as Error & { killed?: boolean; stdout?: string; stderr?: string }
    return {
      status: 'failed',
      logs: toLogs(err.stdout ?? '', err.stderr ?? ''),
      error: err.killed ? 'Stopped: exceeded the time limit' : err.message
    }
  }
}

/** Returns the changes in the container's /workspace since the baseline, if there are any. */
async function collectPatch(name: string, diffName: string): Promise<string | undefined> {
  const options = { timeout: COLLECT_LIMIT_MINUTES * 60_000, killSignal: 'SIGKILL' as const }
  // After a timeout the command is still running, and could change files while we read them.
  await exec('docker', ['stop', '--time', '0', name], options)
  const { stdout } = await exec('docker', ['start', '--attach', diffName], {
    ...options,
    encoding: 'buffer',
    maxBuffer: 100 * 1024 ** 2
  })
  // shortcut: changes to text files that aren't UTF-8 are rejected rather than garbled, return the
  // patch as bytes when a benchmark needs them.
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(stdout) || undefined
}
