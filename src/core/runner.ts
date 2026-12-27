import type { AgentAdapter, AgentRunOutput } from './adapter'
import type { BenchmarkConfig } from './config'
import type { BenchmarkResult, RunResult } from './types'
import { resolveCommit } from './workspace'

export interface RunOptions {
  /** Injectable clock so results can be reproduced exactly in tests. */
  now?: () => Date
}

export async function runBenchmark(
  config: BenchmarkConfig,
  adapters: AgentAdapter[],
  { now = () => new Date() }: RunOptions = {}
): Promise<BenchmarkResult> {
  // Keep the approved configuration independent of caller and adapter mutations.
  const configSnapshot = structuredClone(config)
  const byId = new Map(adapters.map((a) => [a.id, a]))
  const missing = configSnapshot.competitors.filter((c) => !byId.has(c.adapter))
  if (missing.length) {
    const list = missing.map((c) => `"${c.adapter}" (competitor "${c.id}")`).join(', ')
    throw new Error(
      `Unknown adapter ${list}. Registered adapters: ${[...byId.keys()].join(', ') || 'none'}`
    )
  }

  const startedAt = now()
  const task = structuredClone(configSnapshot.task)
  // A name such as HEAD could move during the benchmark. If it can't be resolved, each run says so.
  task.repository.commit = await resolveCommit(task.repository, AbortSignal.timeout(30_000)).catch(
    () => task.repository.commit
  )
  const runs: RunResult[] = []
  // shortcut: competitors run one at a time; bounded concurrency is a later phase.
  for (const competitor of configSnapshot.competitors) {
    const adapter = byId.get(competitor.adapter)!
    const runStart = now()
    let output: AgentRunOutput
    try {
      output = await adapter.run(
        structuredClone({ task, competitor, limits: configSnapshot.limits })
      )
    } catch (err) {
      // One crashing agent must not abort the whole benchmark.
      output = {
        status: 'failed',
        logs: [],
        error: `Adapter threw: ${(err as Error)?.message ?? err}`
      }
    }
    const runEnd = now()
    runs.push({
      competitorId: competitor.id,
      adapterId: adapter.id,
      model: competitor.model,
      source: adapter.kind,
      status: output.status,
      patch: output.patch ?? null,
      logs: output.logs,
      error: output.error ?? null,
      metrics: output.metrics ?? {},
      startedAt: runStart.toISOString(),
      finishedAt: runEnd.toISOString(),
      durationMs: runEnd.getTime() - runStart.getTime()
    })
  }

  return {
    benchmarkId: configSnapshot.id,
    configSnapshot,
    containsMockResults: runs.some((r) => r.source === 'mock'),
    runs,
    startedAt: startedAt.toISOString(),
    finishedAt: now().toISOString()
  }
}
