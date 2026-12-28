import { execFileSync } from 'node:child_process'
import { it } from 'vitest'

/** Test helper: runs docker and returns its output. */
export const docker = (...args: string[]): string =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe' })

function dockerIsRunning(): boolean {
  try {
    return docker('info', '--format', '{{.OSType}}').trim() === 'linux'
  } catch {
    return false
  }
}

/** Test helper: a test that is skipped unless Docker runs Linux containers. */
export const itDocker = it.skipIf(!dockerIsRunning())
