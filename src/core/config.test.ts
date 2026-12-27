import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ConfigError, loadConfig, parseConfig } from './config'

const EXAMPLE = join(__dirname, '../../examples/basic/benchmark.json')

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests mutate configs into invalid shapes
function validConfig(): Record<string, any> {
  return {
    version: 1,
    id: 'b1',
    name: 'Bench',
    task: { prompt: 'Fix it', repository: { path: 'repo', commit: 'abc123' } },
    competitors: [
      { id: 'a', adapter: 'mock-fixer', model: 'm1' },
      { id: 'b', adapter: 'mock-broken', model: 'm2' }
    ],
    limits: { timeoutSeconds: 60 }
  }
}

function problemsOf(data: unknown): string[] {
  try {
    parseConfig(data)
  } catch (err) {
    expect(err).toBeInstanceOf(ConfigError)
    return (err as ConfigError).problems
  }
  throw new Error('expected parseConfig to throw')
}

describe('parseConfig', () => {
  it('accepts a valid config', () => {
    expect(parseConfig(validConfig()).competitors).toHaveLength(2)
  })

  it('reports a missing field by path', () => {
    const c = validConfig()
    delete c.task.repository.commit
    expect(problemsOf(c)).toEqual([expect.stringMatching(/^task\.repository\.commit: /)])
  })

  it('reports a wrong type by path', () => {
    const c = validConfig()
    c.limits.timeoutSeconds = '60'
    expect(problemsOf(c)).toEqual([expect.stringMatching(/^limits\.timeoutSeconds: /)])
  })

  it('rejects unknown keys', () => {
    const c = validConfig()
    c.competitors[0].temperature = 0.2
    expect(problemsOf(c)[0]).toMatch(/^competitors\[0\]: .*temperature/)
  })

  it('accepts reference links, but only http(s) ones without credentials', () => {
    const c = validConfig()
    c.task.links = ['https://example.com/issues/1?tab=a#comment']
    expect(parseConfig(c).task.links).toEqual(c.task.links)
    c.task.links = ['file:///etc/passwd', 'nope', 'https://user:secret@example.com']
    expect(problemsOf(c)).toEqual([
      'task.links[0]: Must be an http(s) URL',
      'task.links[1]: Must be an http(s) URL',
      'task.links[2]: Must not contain a username or password'
    ])
  })

  it('accepts optional grading, with an image that cannot act as a docker option', () => {
    const c = validConfig()
    c.grading = { image: 'node:24-alpine', command: 'node check.js', timeoutSeconds: 60 }
    expect(parseConfig(c).grading).toEqual(c.grading)
    c.grading = { image: '--privileged', command: ' ', timeoutSeconds: 0 }
    expect(problemsOf(c)).toEqual([
      'grading.image: Must be an image name',
      'grading.command: Must be a non-empty string',
      expect.stringMatching(/^grading\.timeoutSeconds: /)
    ])
  })

  it('requires at least two competitors', () => {
    const c = validConfig()
    c.competitors.pop()
    expect(problemsOf(c)).toEqual(['competitors: A benchmark needs at least 2 competitors'])
  })

  it('rejects duplicate competitor ids', () => {
    const c = validConfig()
    c.competitors[1].id = 'a'
    expect(problemsOf(c)).toEqual(['competitors[1].id: Duplicate competitor id "a"'])
  })

  it('rejects empty strings and reports every problem at once', () => {
    const c = validConfig()
    c.name = '  '
    c.version = 2
    expect(problemsOf(c)).toHaveLength(2)
  })

  it('puts all problems in the error message', () => {
    const c = validConfig()
    c.competitors[1].id = 'a'
    expect(() => parseConfig(c)).toThrow(
      /Invalid benchmark configuration:\n {2}- competitors\[1\]\.id/
    )
  })
})

describe('loadConfig', () => {
  it('loads the example benchmark', async () => {
    const config = await loadConfig(EXAMPLE)
    expect(config.id).toBe('basic-sum-fix')
  })

  it('names the file when it does not exist', async () => {
    await expect(loadConfig('nope/missing.json')).rejects.toThrow(
      /Cannot read benchmark config "nope\/missing.json"/
    )
  })

  it('names the file when the JSON is invalid', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentbench-'))
    const file = join(dir, 'bad.json')
    await writeFile(file, '{ "version": 1,')
    await expect(loadConfig(file)).rejects.toThrow(/is not valid JSON/)
  })

  it('names the file when validation fails', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'agentbench-'))
    const file = join(dir, 'invalid.json')
    await writeFile(file, JSON.stringify({ ...validConfig(), competitors: [] }))
    const err = await loadConfig(file).catch((e) => e)
    expect(err).toBeInstanceOf(ConfigError)
    expect(err.message).toContain(file)
    expect(err.problems).toEqual(['competitors: A benchmark needs at least 2 competitors'])
  })
})
