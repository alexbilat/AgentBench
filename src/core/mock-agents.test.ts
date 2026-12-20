import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AgentRunInput } from './adapter'
import { mockBrokenAgent, mockFixerAgent } from './mock-agents'

const input: AgentRunInput = {
  task: { prompt: 'Fix it', repository: { path: 'repo', commit: 'abc' } },
  competitor: { id: 'c', adapter: 'x', model: 'm' },
  limits: { timeoutSeconds: 60 }
}

describe('mock agents', () => {
  it('are deterministic', async () => {
    for (const agent of [mockFixerAgent, mockBrokenAgent]) {
      expect(await agent.run(input)).toEqual(await agent.run(input))
    }
  })

  it('are marked as mock', () => {
    expect(mockFixerAgent.kind).toBe('mock')
    expect(mockBrokenAgent.kind).toBe('mock')
  })

  it('have different outcomes', async () => {
    const fixed = await mockFixerAgent.run(input)
    const broken = await mockBrokenAgent.run(input)
    expect(fixed).toMatchObject({
      status: 'succeeded',
      patch: expect.stringContaining('+++ b/sum.js')
    })
    expect(broken).toMatchObject({ status: 'failed', error: expect.any(String) })
    expect(broken.patch).toBeUndefined()
  })

  it("mock-fixer's patch really fixes the example fixture", async () => {
    // Guards against the canned patch drifting from the fixture. Works on a temp copy.
    const dir = mkdtempSync(join(tmpdir(), 'agentbench-fixture-'))
    cpSync(join(__dirname, '../../examples/basic/repo'), dir, { recursive: true })
    const { patch } = await mockFixerAgent.run(input)
    writeFileSync(join(dir, 'fix.patch'), patch!)
    execFileSync('git', ['apply', 'fix.patch'], { cwd: dir })
    expect(execFileSync('node', ['check.js'], { cwd: dir, encoding: 'utf8' })).toContain(
      'all checks passed'
    )
  })
})
