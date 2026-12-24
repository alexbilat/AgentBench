import { execFile } from 'node:child_process'
import { expect, it, vi } from 'vitest'
import { dockerAgent } from './docker-agent'

vi.mock('node:child_process', () => ({
  execFile: vi.fn((_file, args, _options, callback) =>
    callback(
      args[0] === 'run'
        ? Object.assign(new Error('killed'), { killed: true, stdout: 'evidence\n', stderr: '' })
        : new Error('daemon stalled')
    )
  )
}))

it('keeps the logs and reports the problem when cleanup fails, and never waits forever', async () => {
  const result = await dockerAgent.run({
    task: { prompt: 'p', repository: { path: 'repo', commit: 'HEAD' } },
    competitor: {
      id: 'c',
      adapter: 'docker',
      model: 'm',
      options: { image: 'alpine', command: ['true'] }
    },
    limits: { timeoutSeconds: 1 }
  })
  expect(result).toMatchObject({ status: 'failed', logs: ['evidence'] })
  expect(result.error).toMatch(/^Stopped: .*cleanup.*daemon stalled/is)
  expect(execFile).toHaveBeenLastCalledWith(
    'docker',
    expect.arrayContaining(['rm', '--force']),
    expect.objectContaining({ timeout: expect.any(Number) }),
    expect.any(Function)
  )
})
