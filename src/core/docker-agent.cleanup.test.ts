import { existsSync } from 'node:fs'
import { PassThrough, Readable } from 'node:stream'
import { beforeEach, expect, it, vi } from 'vitest'
import type { AgentRunOutput } from './adapter'
import { dockerAgent } from './docker-agent'
import { prepareWorkspace } from './workspace'

const docker = vi.hoisted(() => vi.fn<(args: string[], options: object) => Promise<unknown>>())

vi.mock('node:child_process', async () => {
  const { promisify } = await import('node:util')
  // execFile's own promisified form: a promise that also carries the child process.
  const promisified = (_file: string, args: string[], options: object): object =>
    Object.assign(docker(args, options), { child: { stdin: new PassThrough().resume() } })
  return { execFile: Object.assign(vi.fn(), { [promisify.custom]: promisified }) }
})
vi.mock('./workspace', () => ({ BASELINE_GIT_DIR: 'git', prepareWorkspace: vi.fn() }))

/** Only the patch is read as bytes. */
const success = (options: object): object => ({
  stdout: 'encoding' in options ? Buffer.from('') : '',
  stderr: ''
})

beforeEach(() => {
  docker.mockReset().mockImplementation(async (_args, options) => success(options))
  vi.mocked(prepareWorkspace)
    .mockReset()
    .mockImplementation(async () => Readable.from([]))
})

const failOn = (failures: Record<string, Error>): void => {
  docker.mockImplementation(async ([command], options) => {
    if (failures[command]) throw failures[command]
    return success(options)
  })
}
const run = (): Promise<AgentRunOutput> =>
  dockerAgent.run({
    task: { prompt: 'p', repository: { path: 'repo', commit: 'HEAD' } },
    competitor: {
      id: 'c',
      adapter: 'docker',
      model: 'm',
      options: { image: 'alpine', command: ['true'] }
    },
    limits: { timeoutSeconds: 1 }
  })
const commands = (): string[] => docker.mock.calls.map(([args]) => args[0])
const tempDirExists = (): boolean => existsSync(vi.mocked(prepareWorkspace).mock.calls[0][1])

it('keeps the logs and reports the problem when cleanup fails, and never waits forever', async () => {
  failOn({
    start: Object.assign(new Error('killed'), { killed: true, stdout: 'evidence\n', stderr: '' }),
    rm: new Error('daemon stalled')
  })
  const result = await run()
  expect(result).toMatchObject({ status: 'failed', logs: ['evidence'] })
  expect(result.error).toMatch(/^Stopped: .*cleanup.*daemon stalled/is)
  expect(docker).toHaveBeenLastCalledWith(
    expect.arrayContaining(['rm', '--force']),
    expect.objectContaining({ timeout: expect.any(Number) })
  )
  for (const [args, options] of docker.mock.calls) {
    const limit = ['create', 'cp'].includes(args[0]) ? 'signal' : 'timeout'
    expect(options).toHaveProperty(limit)
  }
  expect(tempDirExists()).toBe(false)
})

it('removes the container and temporary files when setup fails', async () => {
  failOn({ cp: new Error('disk full') })
  expect(await run()).toEqual({ status: 'failed', logs: [], error: 'Setup failed: disk full' })
  expect(commands()).toEqual(['create', 'create', 'cp', 'rm'])
  expect(tempDirExists()).toBe(false)
})

it('fails the run but keeps its logs when the changes cannot be collected', async () => {
  docker.mockImplementation(async ([command], options) => {
    if (command === 'stop') throw new Error('daemon stalled')
    return command === 'start' ? { stdout: 'evidence\n', stderr: '' } : success(options)
  })
  expect(await run()).toEqual({
    status: 'failed',
    logs: ['evidence'],
    error: 'Could not collect the changes: daemon stalled'
  })
  expect(commands().at(-1)).toBe('rm')
  expect(tempDirExists()).toBe(false)
})

it('does not touch Docker when the repository cannot be read', async () => {
  vi.mocked(prepareWorkspace).mockRejectedValue(new Error('bad commit'))
  expect(await run()).toEqual({ status: 'failed', logs: [], error: 'Setup failed: bad commit' })
  expect(commands()).toEqual([])
  expect(tempDirExists()).toBe(false)
})
