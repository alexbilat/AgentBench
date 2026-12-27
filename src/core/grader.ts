import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { BenchmarkGrading, BenchmarkTask } from './config'
import { runContainer, withContainer } from './container'
import type { GradingResult } from './types'
import { PatchError } from './workspace'

const exec = promisify(execFile)

/**
 * Runs the test command on the original repository with `patch` applied, in a new container.
 * shortcut: the patch can change the tests themselves, supply them separately before trusting a
 * real agent's pass.
 */
export async function gradePatch(
  task: BenchmarkTask,
  { image, command, timeoutSeconds }: BenchmarkGrading,
  patch?: string
): Promise<GradingResult> {
  const args = ['--entrypoint', 'sh', image, '-c', command]
  try {
    return await withContainer('grading', { task, patch }, args, async ({ name }) => {
      const start = performance.now()
      const { logs, error = null, timedOut } = await runContainer(name, timeoutSeconds)
      const run = { logs, durationMs: Math.round(performance.now() - start) }
      if (timedOut) return { ...run, status: 'timed-out', exitCode: null, error }
      const exitCode = await readExitCode(name).catch(() => null)
      // An error despite exit code 0 means that the output was cut off.
      if (exitCode === null || (exitCode === 0 && error)) {
        return { ...run, status: 'error', exitCode, error: error ?? 'The command did not finish' }
      }
      return { ...run, status: exitCode === 0 ? 'passed' : 'failed', exitCode, error: null }
    })
  } catch (err) {
    return {
      status: err instanceof PatchError ? 'patch-error' : 'error',
      exitCode: null,
      logs: [],
      error: (err as Error).message,
      durationMs: 0
    }
  }
}

/** Null if the command never ran or finished. The docker CLI also exits with 1 for its own errors. */
async function readExitCode(name: string): Promise<number | null> {
  const format = '{{.State.Status}} {{.State.ExitCode}}'
  const { stdout } = await exec('docker', ['inspect', '--format', format, name], {
    timeout: 30_000,
    killSignal: 'SIGKILL'
  })
  const [status, exitCode] = stdout.trim().split(' ')
  return status === 'exited' ? Number(exitCode) : null
}
