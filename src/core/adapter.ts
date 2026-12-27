import type { BenchmarkLimits, BenchmarkTask, Competitor } from './config'

/** Metrics an agent actually reported. Leave a field out when the provider doesn't expose it. */
export interface RunMetrics {
  inputTokens?: number
  outputTokens?: number
  costUsd?: number
}

export interface AgentRunInput {
  task: BenchmarkTask
  competitor: Competitor
  limits: BenchmarkLimits
}

export interface AgentRunOutput {
  status: 'succeeded' | 'failed'
  /** Unified diff of the agent's changes: empty if it made none, left out if they are unknown. */
  patch?: string
  logs: string[]
  error?: string
  metrics?: RunMetrics
}

/**
 * The contract every coding-agent integration implements. `kind` marks whether
 * results come from a real agent or a mock, so the two are never confused.
 */
export interface AgentAdapter {
  id: string
  kind: 'mock' | 'real'
  run(input: AgentRunInput): Promise<AgentRunOutput>
}
