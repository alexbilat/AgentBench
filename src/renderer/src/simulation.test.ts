import { expect, test } from 'vitest'
import { rubric } from './benchmarks'
import { assessments, checks, DURATION, findings, parsePatch, runs, snapshotAt } from './simulation'

test('parsePatch numbers both sides of a change', () => {
  const lines = parsePatch('--- a/x\n+++ b/x\n@@ -4,3 +4,3 @@\n keep\n-- old\n+++ new\n end\n')
  expect(lines).toEqual([
    { type: 'context', old: 4, new: 4, text: 'keep' },
    { type: 'del', old: 5, text: '- old' },
    { type: 'add', new: 5, text: '++ new' },
    { type: 'context', old: 6, new: 6, text: 'end' }
  ])
})

test('a run moves from queued to running to its outcome', () => {
  const [a, b] = runs
  expect(snapshotAt(a, 0)).toMatchObject({ status: 'queued', tokens: [0, 0], events: [] })
  expect(snapshotAt(a, 7).status).toBe('running')
  expect(snapshotAt(a, 7).checks).toEqual(['passed', 'failed', 'pending'])
  // A is done while B is still working, and its clock stops.
  expect(snapshotAt(a, 30)).toMatchObject({ status: 'succeeded', elapsed: 24.6 })
  expect(snapshotAt(b, 30).status).toBe('running')
  expect(snapshotAt(b, DURATION)).toMatchObject({ status: 'failed', tokens: [14310, 874] })
})

test('the script agrees with itself', () => {
  for (const run of runs) {
    run.events.forEach((e, i) => {
      expect(e.end).toBeGreaterThan(e.start)
      if (i) expect(e.start).toBeGreaterThanOrEqual(run.events[i - 1].end)
    })
    const expected = checks.map((c) => (c.actual[run.id] === c.expected ? 'passed' : 'failed'))
    expect(snapshotAt(run, DURATION).checks).toEqual(expected)
  }
  for (const { run, line } of findings) {
    const { patch } = runs.find((r) => r.id === run)!
    expect(parsePatch(patch).some((l) => l.new === line)).toBe(true)
  }
  expect(Object.keys(assessments)).toEqual(rubric.map((r) => r.id))
})
