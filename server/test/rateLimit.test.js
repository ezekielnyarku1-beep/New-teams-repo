import test from 'node:test'
import assert from 'node:assert/strict'
import { createWriteLimiter } from '../src/rateLimit.js'

const call = (limiter, method, userId) => {
  let passed = false
  const headers = {}
  limiter({ method, user: { id: userId } }, { set: (name, value) => { headers[name] = value } }, () => { passed = true })
  return { passed, headers }
}

test('changes are limited per person per minute; reads never are', () => {
  let time = 0
  const limiter = createWriteLimiter({ max: 2, windowMs: 60000, now: () => time })
  assert.equal(call(limiter, 'POST', 'a').passed, true)
  assert.equal(call(limiter, 'PATCH', 'a').passed, true)
  assert.throws(() => call(limiter, 'DELETE', 'a'), error => error.status === 429)
  assert.equal(call(limiter, 'GET', 'a').passed, true)
  assert.equal(call(limiter, 'POST', 'b').passed, true)
  time = 60000
  assert.equal(call(limiter, 'POST', 'a').passed, true)
})
