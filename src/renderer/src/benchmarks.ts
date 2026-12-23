export interface CompetitorDraft {
  id: string
  agent: string
  model: string
}

export interface BenchmarkDraft {
  id: string
  name: string
  prompt: string
  repository: { path: string; commit: string }
  competitors: CompetitorDraft[]
  timeoutSeconds: number
  testCommand: string
  /** Calendar date, YYYY-MM-DD. */
  updatedOn: string
}

// The engine's mock adapters (src/core/mock-agents.ts), the only agents that exist.
export const agents = [
  { id: 'mock-fixer', behaviour: 'Always returns the correct patch for the example repository.' },
  { id: 'mock-broken', behaviour: 'Always fails, to exercise failed runs.' }
]

export const rubric = [
  {
    id: 'cause',
    name: 'Fixes the cause',
    requirement: 'The change removes the underlying defect, not only the reported symptom.'
  },
  {
    id: 'scope',
    name: 'Stays in scope',
    requirement: 'Only code needed for the task is changed.'
  },
  {
    id: 'clarity',
    name: 'Leaves the code clear',
    requirement: 'Names, comments and structure still describe what the code does.'
  }
]

/** The only benchmark with a scripted run (simulation.ts). */
export const SIMULATED_ID = 'sum-fix'

export const blankBenchmark: BenchmarkDraft = {
  id: 'new',
  name: '',
  prompt: '',
  repository: { path: '', commit: '' },
  competitors: [
    { id: 'a', agent: 'mock-fixer', model: '' },
    { id: 'b', agent: 'mock-broken', model: '' }
  ],
  timeoutSeconds: 300,
  testCommand: '',
  updatedOn: ''
}

/** Made-up drafts. None of them has been run. */
export const sampleBenchmarks: BenchmarkDraft[] = [
  {
    id: SIMULATED_ID,
    name: 'Fix the off-by-one in sumTo',
    prompt:
      'sumTo(n) should return 1 + 2 + ... + n, but it is off by one. Fix it so `node check.js` passes.',
    repository: { path: 'examples/basic/repo', commit: '06d8bf4' },
    competitors: [
      { id: 'a', agent: 'mock-fixer', model: 'mock-model-a' },
      { id: 'b', agent: 'mock-broken', model: 'mock-model-b' }
    ],
    timeoutSeconds: 300,
    testCommand: 'node check.js',
    updatedOn: '2026-12-21'
  },
  {
    id: 'webhook-retry',
    name: 'Retry failed webhook deliveries',
    prompt:
      'Retry a webhook delivery up to 5 times with exponential backoff when the receiver returns a 5xx or times out. Do not retry 4xx responses.',
    repository: { path: '~/code/sample-webhooks', commit: 'a41c9e2' },
    competitors: [
      { id: 'a', agent: 'mock-fixer', model: 'mock-model-a' },
      { id: 'b', agent: 'mock-fixer', model: 'mock-model-b' },
      { id: 'c', agent: 'mock-broken', model: 'mock-model-a' }
    ],
    timeoutSeconds: 900,
    testCommand: 'npm test',
    updatedOn: '2026-12-19'
  },
  {
    id: 'invoice-pages',
    name: 'Paginate the invoice list endpoint',
    prompt:
      'GET /invoices returns every row. Add cursor pagination with a default page size of 50, and keep the existing sort order.',
    repository: { path: '~/code/sample-invoices', commit: '7be03d5' },
    competitors: [
      { id: 'a', agent: 'mock-fixer', model: 'mock-model-b' },
      { id: 'b', agent: 'mock-broken', model: 'mock-model-b' }
    ],
    timeoutSeconds: 600,
    testCommand: 'npm test',
    updatedOn: '2026-12-16'
  },
  {
    id: 'csv-stream',
    name: 'Stream the CSV export',
    prompt:
      'Exporting more than 100,000 rows runs out of memory. Stream rows to the response instead of building the file first.',
    repository: { path: '~/code/sample-reports', commit: 'c90f1ab' },
    competitors: [
      { id: 'a', agent: 'mock-fixer', model: 'mock-model-a' },
      { id: 'b', agent: 'mock-fixer', model: 'mock-model-b' },
      { id: 'c', agent: 'mock-broken', model: 'mock-model-a' },
      { id: 'd', agent: 'mock-broken', model: 'mock-model-b' }
    ],
    timeoutSeconds: 1200,
    testCommand: 'npm test',
    updatedOn: '2026-12-12'
  },
  {
    id: 'flaky-clock',
    name: 'Remove the clock from flaky tests',
    prompt:
      'The scheduler tests fail around midnight. Inject the current time so they pass at any hour, without changing the public API.',
    repository: { path: '~/code/sample-scheduler', commit: '3fd27c8' },
    competitors: [
      { id: 'a', agent: 'mock-fixer', model: 'mock-model-a' },
      { id: 'b', agent: 'mock-broken', model: 'mock-model-a' }
    ],
    timeoutSeconds: 600,
    testCommand: 'npm test',
    updatedOn: '2026-12-09'
  }
]
