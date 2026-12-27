import type { RunMetrics } from './adapter'
import type { BenchmarkConfig } from './config'

export type {
  BenchmarkConfig,
  BenchmarkGrading,
  BenchmarkLimits,
  BenchmarkTask,
  Competitor
} from './config'
export type { AgentAdapter, AgentRunInput, AgentRunOutput, RunMetrics } from './adapter'

export type RunStatus = 'succeeded' | 'failed'

/**
 * `patch-error`: the patch did not apply. `error`: there is no verdict, for example because
 * Docker isn't running or the command printed too much.
 */
export type GradingStatus = 'passed' | 'failed' | 'patch-error' | 'timed-out' | 'error'

/** The outcome of running the test command on one version of the repository. */
export interface GradingResult {
  status: GradingStatus
  /** Null if the command did not finish. */
  exitCode: number | null
  logs: string[]
  error: string | null
  /** How long the command ran, without the setup. */
  durationMs: number
}

/** The outcome of running one competitor. */
export interface RunResult {
  competitorId: string
  adapterId: string
  model: string
  /** 'mock' results come from simulated agents and are not real benchmark evidence. */
  source: 'mock' | 'real'
  status: RunStatus
  /** Empty if the agent changed nothing, null if its changes are unknown. */
  patch: string | null
  logs: string[]
  error: string | null
  metrics: RunMetrics
  /** Whether the changes pass the tests, whatever the agent's own `status`. Null without a known patch. */
  grading: GradingResult | null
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
  /** The original code's result. If it passed, the tests don't detect the problem to solve. */
  baselineGrading: GradingResult | null
  runs: RunResult[]
  startedAt: string
  finishedAt: string
}
