import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { z } from 'zod'
import type { AgentAdapter, AgentRunOutput } from './adapter'
import { prepareWorkspace } from './workspace'

const exec = promisify(execFile)

/** Covers preparing the files, downloading the image and filling the container. */
const SETUP_LIMIT_MINUTES = 10

const optionsSchema = z.strictObject({
  image: z.string().regex(/^[^-\s]\S*$/, 'Must be an image name'),
  command: z.array(z.string()).min(1)
})

/**
 * Runs `options.command` in a fresh `options.image` container that holds the task's repository in
 * /workspace and its details in /agentbench. The container is removed when the command finishes.
 */
export const dockerAgent: AgentAdapter = {
  id: 'docker',
  kind: 'real',
  async run(input) {
    const { image, command } = optionsSchema.parse(input.competitor.options)
    const name = `agentbench-${randomUUID()}`
    const dir = await mkdtemp(join(tmpdir(), 'agentbench-'))
    // SIGKILL: the docker CLI forwards SIGTERM to the container, which may ignore it.
    const setup = {
      signal: AbortSignal.timeout(SETUP_LIMIT_MINUTES * 60_000),
      killSignal: 'SIGKILL' as const
    }
    let containerMayExist = false
    let output: AgentRunOutput
    try {
      const files = await prepareWorkspace(input, dir, setup.signal)
      containerMayExist = true
      // An empty volume hides anything the image has in /workspace, which `docker cp` would keep.
      const mount = 'type=volume,dst=/workspace,volume-nocopy'
      const workspace = ['--mount', mount, '--workdir', '/workspace']
      await exec(
        'docker',
        ['create', '--quiet', '--name', name, ...workspace, image, ...command],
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
    } catch (err) {
      const reason = setup.signal.aborted
        ? `exceeded ${SETUP_LIMIT_MINUTES} minutes`
        : (err as Error).message
      output = { status: 'failed', logs: [], error: `Setup failed: ${reason}` }
    }

    const errors = output.error ? [output.error] : []
    if (containerMayExist) {
      await exec('docker', ['rm', '--force', '--volumes', name], {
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
