import type { AgentAdapter } from './adapter'

// Mock agents return fixed output: no randomness, no clock, no I/O.

const FIX_PATCH = `--- a/sum.js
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

/** Always "fixes" the fixture bug. */
export const mockFixerAgent: AgentAdapter = {
  id: 'mock-fixer',
  kind: 'mock',
  async run({ competitor }) {
    return {
      status: 'succeeded',
      patch: FIX_PATCH,
      logs: [
        `[mock-fixer] model=${competitor.model}`,
        '[mock-fixer] read sum.js',
        '[mock-fixer] changed loop bound from < to <='
      ]
    }
  }
}

/** Always fails without producing a patch. */
export const mockBrokenAgent: AgentAdapter = {
  id: 'mock-broken',
  kind: 'mock',
  async run({ competitor }) {
    return {
      status: 'failed',
      logs: [`[mock-broken] model=${competitor.model}`, '[mock-broken] gave up'],
      error: 'Mock agent could not produce a patch'
    }
  }
}

export const mockAgents: AgentAdapter[] = [mockFixerAgent, mockBrokenAgent]
