// Known test for the fixture. Fails until the bug in sum.js is fixed. Run: node check.js
import assert from 'node:assert/strict'
import { sumTo } from './sum.js'

assert.equal(sumTo(0), 0)
assert.equal(sumTo(1), 1)
assert.equal(sumTo(4), 10)
console.log('all checks passed')
