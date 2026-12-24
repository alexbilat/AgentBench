import { execFileSync } from 'node:child_process'
import { expect, it } from 'vitest'
import type { AgentRunOutput } from './adapter'
import { dockerAgent } from './docker-agent'

const docker = (...args: string[]): string =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe' })

function dockerIsRunning(): boolean {
  try {
    return docker('info', '--format', '{{.OSType}}').trim() === 'linux'
  } catch {
    return false
  }
}

const run = (script: string, timeoutSeconds = 60): Promise<AgentRunOutput> =>
  dockerAgent.run({
    task: { prompt: 'p', repository: { path: 'repo', commit: 'HEAD' } },
    competitor: {
      id: 'c',
      adapter: 'docker',
      model: 'm',
      options: { image: 'alpine', command: ['sh', '-c', script] }
    },
    limits: { timeoutSeconds }
  })

const itDocker = it.skipIf(!dockerIsRunning())
const leftovers = (): string => docker('ps', '--all', '--quiet', '--filter', 'name=agentbench-')

itDocker(
  'gives each run its own container, returns its output and removes it',
  async () => {
    docker('pull', '--quiet', 'alpine')

    const [a, b] = await Promise.all([run('hostname'), run('hostname')])
    expect(a.status).toBe('succeeded')
    expect(a.logs).toHaveLength(1)
    expect(a.logs).not.toEqual(b.logs)

    expect(await run('echo out; echo err >&2; exit 3')).toMatchObject({
      status: 'failed',
      logs: ['out', 'err']
    })
    expect(await run('sleep 60', 3)).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/^Stopped/)
    })

    expect(leftovers()).toBe('')
  },
  120_000
)

itDocker(
  'removes a container that is still running after its output overflows',
  async () => {
    const result = await run('head -c 11000000 /dev/zero; sleep 20')
    expect(leftovers()).toBe('')
    expect(result).toMatchObject({ status: 'failed', error: expect.stringContaining('maxBuffer') })
  },
  60_000
)

itDocker(
  'reports a timeout that hits before the container exists',
  async () => {
    expect(await run('sleep 20', 0.001)).toEqual({
      status: 'failed',
      logs: [],
      error: 'Stopped: exceeded the time limit'
    })
  },
  60_000
)

itDocker(
  'keeps unterminated stdout and stderr lines apart',
  async () => {
    expect((await run('printf out; printf err >&2')).logs).toEqual(['out', 'err'])
  },
  60_000
)
