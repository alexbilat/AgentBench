import { join } from 'node:path'
import { expect, it } from 'vitest'
import { loadConfig, mockAgents, runBenchmark } from './index'

const EXAMPLE_DIR = join(__dirname, '../../examples/basic')

it('runs the example benchmark end to end', async () => {
  const config = await loadConfig(join(EXAMPLE_DIR, 'benchmark.json'))
  let t = Date.UTC(2026, 0, 1)
  const result = await runBenchmark(config, mockAgents, { now: () => new Date((t += 1000)) })

  expect(result.containsMockResults).toBe(true)
  // Committed so you can read what a structured result looks like. Update with `npx vitest -u`.
  await expect(JSON.stringify(result, null, 2) + '\n').toMatchFileSnapshot(
    join(EXAMPLE_DIR, 'expected-result.json')
  )
})
