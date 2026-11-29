import test from 'node:test'
import assert from 'node:assert/strict'
import { progressCaption } from '../src/lib/progress.js'

test('progress caption counts done and in-progress issues, or says there are none', () => {
  assert.equal(progressCaption({ issueCount: 0 }), 'No issues yet')
  assert.equal(progressCaption(), 'No issues yet')
  assert.equal(progressCaption({ issueCount: 8, doneCount: 3, inProgressCount: 2 }), '3 of 8 done · 2 in progress')
  assert.equal(progressCaption({ issueCount: 4, doneCount: 4, inProgressCount: 0 }), '4 of 4 done')
})
