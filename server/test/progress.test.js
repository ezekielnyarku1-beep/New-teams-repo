import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculateProgress } from '../src/progress.js'

test('no issues means 0% and an issue count of 0', () => {
  assert.deepEqual(calculateProgress({}), {
    issueCount: 0,
    activeCount: 0,
    doneCount: 0,
    inProgressCount: 0,
    donePercent: 0,
    inProgressPercent: 0,
  })
})

test('done and in progress are divided by all issues', () => {
  const progress = calculateProgress({ TODO: 2, IN_PROGRESS: 1, DONE: 1 })
  assert.equal(progress.issueCount, 4)
  assert.equal(progress.activeCount, 4)
  assert.equal(progress.donePercent, 25)
  assert.equal(progress.inProgressPercent, 25)
})

test('percentages are rounded to whole numbers', () => {
  const progress = calculateProgress({ TODO: 1, IN_PROGRESS: 1, DONE: 1 })
  assert.equal(progress.donePercent, 33)
  assert.equal(progress.inProgressPercent, 34)
})

test('everything done is 100%', () => {
  assert.equal(calculateProgress({ DONE: 5 }).donePercent, 100)
})

test('done and in progress never add up to more than 100%', () => {
  const progress = calculateProgress({ DONE: 1, IN_PROGRESS: 7 })
  assert.equal(progress.donePercent, 13)
  assert.equal(progress.inProgressPercent, 87)
})

test('100% only when every issue is done, and anything done is at least 1%', () => {
  const almost = calculateProgress({ TODO: 1, DONE: 199 })
  assert.equal(almost.donePercent, 99)
  assert.equal(almost.inProgressPercent, 0)
  const barely = calculateProgress({ TODO: 299, DONE: 1 })
  assert.equal(barely.donePercent, 1)
  const startedOnly = calculateProgress({ TODO: 299, IN_PROGRESS: 1 })
  assert.equal(startedOnly.donePercent, 0)
  assert.equal(startedOnly.inProgressPercent, 1)
  const nearlyStarted = calculateProgress({ IN_PROGRESS: 199, TODO: 1 })
  assert.equal(nearlyStarted.donePercent + nearlyStarted.inProgressPercent, 99)
})
