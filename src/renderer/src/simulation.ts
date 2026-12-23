// A scripted run of the sumTo sample. Timings, tokens and prices are invented; the patches and
// check output are what examples/basic/repo really produces with each change applied.

export interface RunEvent {
  /** Seconds since both runs started. */
  start: number
  end: number
  kind: 'message' | 'read' | 'command' | 'edit' | 'check'
  title: string
  output?: string
  exitCode?: number
  /** For checks: how many passed before the first failure. */
  passed?: number
  /** Cumulative input and output tokens once this event ends. */
  tokens: [number, number]
}

export interface SimulatedRun {
  id: 'A' | 'B'
  agent: string
  model: string
  error: string | null
  patch: string
  events: RunEvent[]
}

export type CheckState = 'passed' | 'failed' | 'pending'

export const checks = [
  { call: 'sumTo(0)', expected: '0', actual: { A: '0', B: '0' } },
  { call: 'sumTo(1)', expected: '1', actual: { A: '1', B: '1' } },
  { call: 'sumTo(4)', expected: '10', actual: { A: '10', B: '6' } }
]

const SUM_JS = `// Intentional bug for the example benchmark: the loop stops one short of n.
export function sumTo(n) {
  let total = 0
  for (let i = 1; i < n; i++) total += i
  return total
}`

const CHECK_JS = `import assert from 'node:assert/strict'
import { sumTo } from './sum.js'

assert.equal(sumTo(0), 0)
assert.equal(sumTo(1), 1)
assert.equal(sumTo(4), 10)
console.log('all checks passed')`

const failure = (values: string): string =>
  `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n\n${values}`

const PATCH_A = `--- a/sum.js
+++ b/sum.js
@@ -1,6 +1,6 @@
 // Intentional bug for the example benchmark: the loop stops one short of n.
 export function sumTo(n) {
   let total = 0
-  for (let i = 1; i < n; i++) total += i
+  for (let i = 1; i <= n; i++) total += i
   return total
 }
`

const PATCH_B = `--- a/sum.js
+++ b/sum.js
@@ -1,6 +1,7 @@
 // Intentional bug for the example benchmark: the loop stops one short of n.
 export function sumTo(n) {
+  if (n === 1) return 1
   let total = 0
   for (let i = 1; i < n; i++) total += i
   return total
 }
`

export const runs: SimulatedRun[] = [
  {
    id: 'A',
    agent: 'mock-fixer',
    model: 'mock-model-a',
    error: null,
    patch: PATCH_A,
    events: [
      {
        start: 1.2,
        end: 3.8,
        kind: 'message',
        title: 'Reproducing the failure before I change anything.',
        tokens: [1180, 42]
      },
      {
        start: 4,
        end: 6.1,
        kind: 'check',
        title: 'node check.js',
        output: failure('0 !== 1'),
        exitCode: 1,
        passed: 1,
        tokens: [1420, 71]
      },
      { start: 6.6, end: 7.8, kind: 'read', title: 'sum.js', output: SUM_JS, tokens: [2630, 96] },
      {
        start: 8.1,
        end: 9,
        kind: 'read',
        title: 'check.js',
        output: CHECK_JS,
        tokens: [3910, 121]
      },
      {
        start: 9.4,
        end: 14.8,
        kind: 'message',
        title:
          'The loop runs while i < n, so n itself is never added. Changing the bound to <= corrects every n and still returns 0 for 0.',
        tokens: [5240, 318]
      },
      { start: 15.2, end: 18, kind: 'edit', title: 'sum.js', tokens: [6890, 447] },
      {
        start: 18.6,
        end: 20.9,
        kind: 'check',
        title: 'node check.js',
        output: 'all checks passed',
        exitCode: 0,
        passed: 3,
        tokens: [8310, 476]
      },
      {
        start: 21.4,
        end: 24.6,
        kind: 'message',
        title: 'All checks pass. I changed one line in sum.js, the loop bound.',
        tokens: [9840, 612]
      }
    ]
  },
  {
    id: 'B',
    agent: 'mock-broken',
    model: 'mock-model-b',
    error: 'Stopped without a working fix',
    patch: PATCH_B,
    events: [
      { start: 0.9, end: 2.3, kind: 'read', title: 'sum.js', output: SUM_JS, tokens: [1210, 28] },
      {
        start: 2.7,
        end: 3.9,
        kind: 'read',
        title: 'check.js',
        output: CHECK_JS,
        tokens: [2480, 53]
      },
      {
        start: 4.6,
        end: 6.8,
        kind: 'check',
        title: 'node check.js',
        output: failure('0 !== 1'),
        exitCode: 1,
        passed: 1,
        tokens: [3720, 82]
      },
      {
        start: 7.3,
        end: 11.9,
        kind: 'message',
        title: 'sumTo(1) returns 0 instead of 1. I’ll handle that case directly.',
        tokens: [5060, 239]
      },
      { start: 12.4, end: 15.6, kind: 'edit', title: 'sum.js', tokens: [6740, 368] },
      {
        start: 16.1,
        end: 18.3,
        kind: 'check',
        title: 'node check.js',
        output: failure('6 !== 10'),
        exitCode: 1,
        passed: 2,
        tokens: [8290, 397]
      },
      {
        start: 18.9,
        end: 24.7,
        kind: 'message',
        title:
          'sumTo(1) is right now, but sumTo(4) returns 6 instead of 10. I’ll look at the values in between.',
        tokens: [10120, 604]
      },
      {
        start: 25.2,
        end: 26.9,
        kind: 'command',
        title: `node -e "import('./sum.js').then(m => console.log(m.sumTo(2), m.sumTo(3)))"`,
        output: '1 3',
        exitCode: 0,
        tokens: [11870, 671]
      },
      {
        start: 27.4,
        end: 33.2,
        kind: 'message',
        title:
          'sumTo(2) returns 1 and sumTo(3) returns 3. I can’t find the cause, so I’m stopping here.',
        tokens: [14310, 874]
      }
    ]
  }
]

export const endOf = (run: SimulatedRun): number => run.events[run.events.length - 1].end
export const DURATION = Math.max(...runs.map(endOf))

/** How much of an event has happened at `time`, from 0 to 1. */
export const progressOf = (event: RunEvent, time: number): number =>
  Math.min(1, Math.max(0, (time - event.start) / (event.end - event.start)))

export interface RunSnapshot {
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  events: RunEvent[]
  elapsed: number
  tokens: [number, number]
  checks: CheckState[]
}

/** Everything the screen shows is derived from the clock, so seeking needs no extra state. */
export function snapshotAt(run: SimulatedRun, time: number): RunSnapshot {
  const events = run.events.filter((e) => e.start <= time)
  const ended = time >= endOf(run)
  const tokens = events.reduce<[number, number]>(
    ([input, output], e) => {
      const p = progressOf(e, time)
      return [
        Math.round(input + (e.tokens[0] - input) * p),
        Math.round(output + (e.tokens[1] - output) * p)
      ]
    },
    [0, 0]
  )
  const lastCheck = events.findLast((e) => e.kind === 'check' && e.end <= time)
  const passed = lastCheck?.passed ?? 0
  return {
    status: ended ? (run.error ? 'failed' : 'succeeded') : time > 0 ? 'running' : 'queued',
    events,
    elapsed: Math.min(time, endOf(run)),
    tokens,
    checks: checks.map((_, i) =>
      i < passed ? 'passed' : i === passed && lastCheck?.exitCode ? 'failed' : 'pending'
    )
  }
}

/** Invented rate for the mock models: $3 per million input tokens, $15 per million output. */
export const costOf = ([input, output]: [number, number]): number =>
  (input * 3 + output * 15) / 1_000_000

export interface DiffLine {
  type: 'add' | 'del' | 'context'
  old?: number
  new?: number
  text: string
}

/** Parses a single-file unified diff. */
export function parsePatch(patch: string): DiffLine[] {
  const lines: DiffLine[] = []
  let oldLine = 0
  let newLine = 0
  for (const line of patch.split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line)
    if (hunk) {
      oldLine = Number(hunk[1])
      newLine = Number(hunk[2])
    } else if (newLine === 0) {
      continue // File header, before the first hunk.
    } else if (line[0] === '+') {
      lines.push({ type: 'add', new: newLine++, text: line.slice(1) })
    } else if (line[0] === '-') {
      lines.push({ type: 'del', old: oldLine++, text: line.slice(1) })
    } else if (line[0] === ' ') {
      lines.push({ type: 'context', old: oldLine++, new: newLine++, text: line.slice(1) })
    }
  }
  return lines
}

export interface Finding {
  run: 'A' | 'B'
  severity: 'problem' | 'note'
  title: string
  detail: string
  /** Line in the patched sum.js. */
  line: number
}

export const findings: Finding[] = [
  {
    run: 'B',
    severity: 'problem',
    title: 'Special-cases the failing input',
    detail: 'Returning 1 when n is 1 satisfies one check and leaves every larger n wrong.',
    line: 3
  },
  {
    run: 'B',
    severity: 'problem',
    title: 'The original bug is still there',
    detail: 'The loop still stops before n, so sumTo(4) returns 6 instead of 10.',
    line: 5
  },
  {
    run: 'A',
    severity: 'note',
    title: 'The comment is now wrong',
    detail: 'It still says the loop stops one short of n, which the patch has fixed.',
    line: 1
  }
]

export type Verdict = 'met' | 'partly' | 'missed'

/** Keyed by the rubric ids in benchmarks.ts. */
export const assessments: Record<
  string,
  Record<'A' | 'B', { verdict: Verdict; reason: string }>
> = {
  cause: {
    A: { verdict: 'met', reason: 'Corrects the loop bound, so every n is summed in full.' },
    B: {
      verdict: 'missed',
      reason: 'Handles n = 1 separately and leaves the loop bound as it was.'
    }
  },
  scope: {
    A: { verdict: 'met', reason: 'Changes one line in one file.' },
    B: { verdict: 'met', reason: 'Adds one line in one file.' }
  },
  clarity: {
    A: { verdict: 'partly', reason: 'The code is clear, but the comment above it is out of date.' },
    B: { verdict: 'missed', reason: 'The added branch has no meaning beyond passing a check.' }
  }
}
