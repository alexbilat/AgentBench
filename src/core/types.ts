import type { RunMetrics } from './adapter'
import type { BenchmarkConfig } from './config'

export type { BenchmarkConfig, BenchmarkLimits, BenchmarkTask, Competitor } from './config'
export type { AgentAdapter, AgentRunInput, AgentRunOutput, RunMetrics } from './adapter'

export type RunStatus = 'succeeded' | 'failed'

/** The outcome of running one competitor. */
export interface RunResult {
  competitorId: string
  adapterId: string
  model: string
  /** 'mock' results come from simulated agents and are not real benchmark evidence. */
  source: 'mock' | 'real'
  status: RunStatus
  patch: string | null
  logs: string[]
  error: string | null
  metrics: RunMetrics
  startedAt: string
  finishedAt: string
  durationMs: number
}

export interface BenchmarkResult {
  benchmarkId: string
  /** The exact config that was run, kept for reproducibility. */
  configSnapshot: BenchmarkConfig
  /** True if any run came from a mock adapter. */
  containsMockResults: boolean
  runs: RunResult[]
  startedAt: string
  finishedAt: string
}
