import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AgentAdapter, AgentRunInput } from './adapter'
import { parseConfig, type BenchmarkConfig } from './config'
import { commitFixture, git } from './git-fixture'
import { mockAgents } from './mock-agents'
import { runBenchmark } from './runner'

function config(adapters: string[]): BenchmarkConfig {
  return parseConfig({
    version: 1,
    id: 'b1',
    name: 'Bench',
    task: { prompt: 'Fix it', repository: { path: 'repo', commit: 'abc' } },
    competitors: adapters.map((adapter, i) => ({ id: `c${i}`, adapter, model: `m${i}` })),
    limits: { timeoutSeconds: 60 }
  })
}

/** Clock that advances 1 second per call. */
function fakeClock(): () => Date {
  let t = Date.UTC(2026, 0, 1)
  return () => new Date((t += 1000))
}

const throwing: AgentAdapter = {
  id: 'throwing',
  kind: 'mock',
  run: async () => {
    throw new Error('boom')
  }
}

const fakeReal: AgentAdapter = {
  id: 'fake-real',
  kind: 'real',
  run: async () => ({ status: 'succeeded', logs: [], metrics: { inputTokens: 10 } })
}

describe('runBenchmark', () => {
  it('collects one result per competitor in config order', async () => {
    const result = await runBenchmark(config(['mock-fixer', 'mock-broken']), mockAgents, {
      now: fakeClock()
    })
    expect(result.runs.map((r) => [r.competitorId, r.adapterId, r.status])).toEqual([
      ['c0', 'mock-fixer', 'succeeded'],
      ['c1', 'mock-broken', 'failed']
    ])
    expect(result.runs[0]).toMatchObject({
      model: 'm0',
      durationMs: 1000,
      error: null,
      metrics: {}
    })
    expect(result.runs[1].patch).toBeNull()
    expect(result.startedAt).toBe('2026-01-01T00:00:01.000Z')
  })

  it('turns a throwing adapter into a failed run and keeps going', async () => {
    const result = await runBenchmark(config(['throwing', 'mock-fixer']), [...mockAgents, throwing])
    expect(result.runs[0]).toMatchObject({ status: 'failed', error: 'Adapter threw: boom' })
    expect(result.runs[1].status).toBe('succeeded')
  })

  it('rejects unknown adapters before running anything', async () => {
    let calls = 0
    const counting: AgentAdapter = {
      ...mockAgents[0],
      run: async (i) => (calls++, mockAgents[0].run(i))
    }
    await expect(runBenchmark(config(['mock-fixer', 'nope']), [counting])).rejects.toThrow(
      'Unknown adapter "nope" (competitor "c1"). Registered adapters: mock-fixer'
    )
    expect(calls).toBe(0)
  })

  it('labels mock and real results', async () => {
    const mixed = await runBenchmark(config(['mock-fixer', 'fake-real']), [...mockAgents, fakeReal])
    expect(mixed.runs.map((r) => r.source)).toEqual(['mock', 'real'])
    expect(mixed.containsMockResults).toBe(true)
    expect(mixed.runs[1].metrics).toEqual({ inputTokens: 10 })

    const realOnly = await runBenchmark(config(['fake-real', 'fake-real']), [fakeReal])
    expect(realOnly.containsMockResults).toBe(false)
  })

  it('gives every competitor the same commit, even when HEAD moves', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'agentbench-test-'))
    try {
      const sha = commitFixture(repo)
      const received: string[] = []
      const committing: AgentAdapter = {
        id: 'committing',
        kind: 'mock',
        async run({ task }) {
          received.push(task.repository.commit)
          git(repo, ['commit', '--allow-empty', '--message', 'during the run'])
          return { status: 'succeeded', logs: [] }
        }
      }
      const c = config(['committing', 'committing'])
      c.task.repository = { path: repo, commit: 'HEAD' }
      const result = await runBenchmark(c, [committing])
      expect(received).toEqual([sha, sha])
      expect(result.configSnapshot.task.repository.commit).toBe('HEAD')
    } finally {
      rmSync(repo, { recursive: true, force: true, maxRetries: 10 })
    }
  })

  it('keeps a snapshot independent of later caller mutations', async () => {
    const c = config(['mock-fixer', 'mock-broken'])
    const tags = ['approved']
    c.competitors[0].options = { tags }
    const approved = structuredClone(c)
    const result = await runBenchmark(c, mockAgents)

    c.name = 'Edited'
    c.task.prompt = 'Changed task'
    c.task.repository.commit = 'different'
    c.limits.timeoutSeconds = 1
    tags.push('changed')
    c.competitors.pop()

    expect(result.configSnapshot).toEqual(approved)
  })

  it('isolates adapter mutations from other competitors and recorded evidence', async () => {
    const c = config(['mutating', 'mutating'])
    const tags = ['approved']
    for (const competitor of c.competitors) competitor.options = { tags }
    const approved = structuredClone(c)
    const received: AgentRunInput[] = []
    const mutating: AgentAdapter = {
      id: 'mutating',
      kind: 'mock',
      async run(input) {
        received.push(structuredClone(input))
        if (received.length === 1) {
          input.task.prompt = 'Changed task'
          input.task.repository.commit = 'different'
          input.limits.timeoutSeconds = 1
          input.competitor.id = 'changed-id'
          input.competitor.model = 'changed-model'
          const inputTags = input.competitor.options!.tags as string[]
          inputTags.push('changed')
          throw new Error('Failed after mutating input')
        }
        return { status: 'succeeded', logs: [] }
      }
    }

    const result = await runBenchmark(c, [mutating])

    expect(received).toEqual(
      approved.competitors.map((competitor) => ({
        task: approved.task,
        competitor,
        limits: approved.limits
      }))
    )
    expect(c).toEqual(approved)
    expect(result.configSnapshot).toEqual(approved)
    expect(result.runs.map((run) => [run.competitorId, run.model, run.status])).toEqual([
      ['c0', 'm0', 'failed'],
      ['c1', 'm1', 'succeeded']
    ])
  })

  it('preserves the approved config when the caller edits it during execution', async () => {
    const c = config(['waiting', 'mock-fixer'])
    const approved = structuredClone(c)
    let release!: () => void
    const wait = new Promise<void>((resolve) => {
      release = resolve
    })
    const received: AgentRunInput[] = []
    const waiting: AgentAdapter = {
      id: 'waiting',
      kind: 'mock',
      async run(input) {
        await wait
        received.push(structuredClone(input))
        return { status: 'succeeded', logs: [] }
      }
    }
    const observing: AgentAdapter = {
      ...mockAgents[0],
      async run(input) {
        received.push(structuredClone(input))
        return mockAgents[0].run(input)
      }
    }

    const pending = runBenchmark(c, [waiting, observing])
    c.id = 'changed-benchmark'
    c.task.prompt = 'Changed task'
    c.limits.timeoutSeconds = 1
    c.competitors[1].adapter = 'unregistered'
    release()
    const result = await pending

    expect(result.benchmarkId).toBe(approved.id)
    expect(result.configSnapshot).toEqual(approved)
    expect(received).toEqual(
      approved.competitors.map((competitor) => ({
        task: approved.task,
        competitor,
        limits: approved.limits
      }))
    )
  })
})
