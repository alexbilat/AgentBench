import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { prepareWorkspace, type WorkspaceInput } from './workspace'

const exec = promisify(execFile)

/** Covers preparing the files, downloading the image and filling the container. */
const SETUP_LIMIT_MINUTES = 10

export interface PreparedContainer {
  name: string
  /** The temporary host folder that `prepareWorkspace` filled. */
  dir: string
  /** Options that give a docker command the remaining setup time. */
  setup: { signal: AbortSignal; killSignal: 'SIGKILL' }
  /** The containers to remove afterwards. Add any that depend on this one to the front. */
  toRemove: string[]
}

/**
 * Calls `action` with a new container that holds the workspace and is ready to start, then removes it.
 * `args` ends `docker create`: any options, the image and its command. Throws if setup fails; a
 * cleanup problem is added to the error instead, so that it can't cost us the result.
 */
export async function withContainer<T extends { error?: string | null }>(
  purpose: 'agent' | 'grading',
  input: WorkspaceInput,
  args: string[],
  action: (container: PreparedContainer) => Promise<T>
): Promise<T> {
  const name = `agentbench-${purpose}-${randomUUID()}`
  const dir = await mkdtemp(join(tmpdir(), 'agentbench-'))
  // SIGKILL: the docker CLI forwards SIGTERM to the container, which may ignore it.
  const setup = {
    signal: AbortSignal.timeout(SETUP_LIMIT_MINUTES * 60_000),
    killSignal: 'SIGKILL' as const
  }
  const toRemove: string[] = []
  const cleanUp = async (): Promise<string[]> => {
    const problems: string[] = []
    if (toRemove.length) {
      await exec('docker', ['rm', '--force', '--volumes', ...toRemove], {
        timeout: 30_000,
        killSignal: 'SIGKILL'
      }).catch((err: Error) =>
        problems.push(`Container cleanup failed for ${name}: ${err.message}`)
      )
    }
    // Retries: on Windows a process that was just stopped can hold its files for a moment.
    await rm(dir, { recursive: true, force: true, maxRetries: 10 }).catch((err: Error) =>
      problems.push(`Temporary file cleanup failed for ${dir}: ${err.message}`)
    )
    return problems
  }

  let result: T
  try {
    const files = await prepareWorkspace(input, dir, setup.signal)
    toRemove.push(name)
    // An empty volume hides anything the image has in /workspace, which `docker cp` would keep.
    const mount = 'type=volume,dst=/workspace,volume-nocopy'
    const workspace = ['--mount', mount, '--workdir', '/workspace']
    await exec('docker', ['create', '--quiet', '--name', name, ...workspace, ...args], setup)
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
    result = await action({ name, dir, setup, toRemove })
  } catch (e) {
    const err = e as Error
    if (setup.signal.aborted) err.message = `exceeded ${SETUP_LIMIT_MINUTES} minutes`
    err.message = [err.message, ...(await cleanUp())].join('\n')
    throw err
  }
  const problems = await cleanUp()
  if (!problems.length) return result
  return { ...result, error: [result.error, ...problems].filter(Boolean).join('\n') }
}

export interface CommandOutput {
  logs: string[]
  /** Why the command did not succeed. */
  error?: string
  timedOut: boolean
}

/** Starts a prepared container, waits for its command and returns the output. */
export async function runContainer(name: string, timeoutSeconds: number): Promise<CommandOutput> {
  const toLogs = (...streams: string[]): string[] =>
    streams.flatMap((stream) => stream.split(/\r?\n/)).filter(Boolean)
  try {
    const { stdout, stderr } = await exec('docker', ['start', '--attach', name], {
      timeout: timeoutSeconds * 1000,
      killSignal: 'SIGKILL',
      maxBuffer: 10 * 1024 ** 2
    })
    return { logs: toLogs(stdout, stderr), timedOut: false }
  } catch (e) {
    const err = e as Error & { killed?: boolean; stdout?: string; stderr?: string }
    const timedOut = err.killed ?? false
    return {
      logs: toLogs(err.stdout ?? '', err.stderr ?? ''),
      error: timedOut ? 'Stopped: exceeded the time limit' : err.message,
      timedOut
    }
  }
}
