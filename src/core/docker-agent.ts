import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import type { AgentAdapter } from './adapter'

const exec = promisify(execFile)

const optionsSchema = z.strictObject({
  image: z.string().regex(/^[^-\s]\S*$/, 'Must be an image name'),
  command: z.array(z.string()).min(1)
})

/** Runs `options.command` in a fresh `options.image` container, removed when it finishes. */
export const dockerAgent: AgentAdapter = {
  id: 'docker',
  kind: 'real',
  async run({ competitor, limits }) {
    const { image, command } = optionsSchema.parse(competitor.options)
    const name = `agentbench-${randomUUID()}`
    const toLogs = (...streams: string[]): string[] =>
      streams.flatMap((stream) => stream.split(/\r?\n/)).filter(Boolean)
    try {
      const { stdout, stderr } = await exec(
        'docker',
        ['run', '--rm', '--quiet', '--name', name, image, ...command],
        // SIGKILL: the docker CLI forwards SIGTERM to the container, which may ignore it.
        { timeout: limits.timeoutSeconds * 1000, killSignal: 'SIGKILL', maxBuffer: 10 * 1024 ** 2 }
      )
      return { status: 'succeeded', logs: toLogs(stdout, stderr) }
    } catch (e) {
      const err = e as Error & { killed?: boolean; stdout?: string; stderr?: string }
      // The container can outlive the docker CLI (timeout, output overflow), so always remove it.
      const cleanupError = await exec('docker', ['rm', '--force', name], {
        timeout: 30_000,
        killSignal: 'SIGKILL'
      }).then(
        () => '',
        (e: Error) => `\nContainer cleanup failed for ${name}: ${e.message}`
      )
      return {
        status: 'failed',
        logs: toLogs(err.stdout ?? '', err.stderr ?? ''),
        error: (err.killed ? 'Stopped: exceeded the time limit' : err.message) + cleanupError
      }
    }
  }
}
