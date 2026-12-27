import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { AgentAdapter } from './adapter'
import { loadConfig, type BenchmarkGrading } from './config'
import { gradePatch } from './grader'
import { mockAgents } from './mock-agents'
import { runBenchmark } from './runner'

const docker = (...args: string[]): string =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe' })

function dockerIsRunning(): boolean {
  try {
    return docker('info', '--format', '{{.OSType}}').trim() === 'linux'
  } catch {
    return false
  }
}

const itDocker = it.skipIf(!dockerIsRunning())
const example = await loadConfig(join(__dirname, '../../examples/basic/benchmark.json'))
const grading = { image: 'node:24-alpine', command: 'node check.js', timeoutSeconds: 60 }

/** Changes the loop in sumTo to `loop`. The original is `i = 1; i < n`. */
const patchLoop = (loop: string): string => `--- a/sum.js
+++ b/sum.js
@@ -3,3 +3,3 @@
   let total = 0
-  for (let i = 1; i < n; i++) total += i
+  for (let ${loop}; i++) total += i
   return total
`
const agent = (id: string, patch?: string): AgentAdapter => ({
  id,
  kind: 'mock',
  run: async () => ({ status: 'succeeded', patch, logs: [] })
})

itDocker(
  'grades each patch with the real tests, whatever the agent reports',
  async () => {
    const adapters = [
      ...mockAgents,
      agent('wrong', patchLoop('i = 0; i < n')),
      agent('invalid', patchLoop('i = 1; i <= n').replace('i < n', 'i > n')),
      agent('idle', ''),
      agent('lost'),
      agent('endless', patchLoop('i = 1; true'))
    ]
    const result = await runBenchmark(
      {
        ...example,
        competitors: adapters.map(({ id }) => ({ id, adapter: id, model: 'm' })),
        grading: { ...grading, timeoutSeconds: 10 }
      },
      adapters
    )

    expect(result.baselineGrading).toMatchObject({ status: 'failed', exitCode: 1, error: null })
    expect(result.baselineGrading!.logs.join('\n')).toContain('AssertionError')
    expect(result.baselineGrading!.durationMs).toBeGreaterThan(0)
    expect(
      result.runs.map((run) => [
        run.competitorId,
        run.status,
        run.grading?.status,
        run.grading?.exitCode
      ])
    ).toEqual([
      ['mock-fixer', 'succeeded', 'passed', 0],
      ['mock-broken', 'failed', undefined, undefined],
      ['wrong', 'succeeded', 'failed', 1],
      ['invalid', 'succeeded', 'patch-error', null],
      ['idle', 'succeeded', 'failed', 1],
      ['lost', 'succeeded', undefined, undefined],
      ['endless', 'succeeded', 'timed-out', null]
    ])
    expect(result.runs[0].grading!.logs).toEqual(['all checks passed'])
    expect(result.runs[3].grading!.error).toContain('patch failed: sum.js:3')
    expect(result.runs[4].grading).toEqual(result.baselineGrading)
    expect(docker('ps', '--all', '--quiet', '--filter', 'name=agentbench-grading-')).toBe('')
  },
  120_000
)

itDocker(
  'reports a problem that is not the patch’s fault as an error, not a failed test',
  async () => {
    const grade = (changes: Partial<BenchmarkGrading>): Promise<unknown> =>
      gradePatch(example.task, { ...grading, ...changes })
    expect(await grade({ image: 'agentbench.invalid/none' })).toMatchObject({
      status: 'error',
      exitCode: null,
      error: expect.stringContaining('docker create')
    })
    // An image without a shell, and output that is too long to keep.
    expect(await grade({ image: 'hello-world' })).toMatchObject({ status: 'error', exitCode: null })
    expect(await grade({ command: 'head -c 11000000 /dev/zero; sleep 20' })).toMatchObject({
      status: 'error',
      error: expect.stringContaining('maxBuffer')
    })
    expect(await grade({ command: 'head -c 11000000 /dev/zero' })).toMatchObject({
      status: 'error'
    })
    // The test's own exit code, which the docker CLI also uses for its errors.
    expect(await grade({ command: 'exit 125' })).toMatchObject({ status: 'failed', exitCode: 125 })
    expect(docker('ps', '--all', '--quiet', '--filter', 'name=agentbench-grading-')).toBe('')
  },
  120_000
)
