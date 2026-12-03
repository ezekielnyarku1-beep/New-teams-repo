import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildConnectorPaths,
  isClosedSubIssue,
  sliceSubIssues,
  sortSubIssues,
  subIssueProgress,
} from '../src/lib/subIssues.js'

test('sortSubIssues orders by status then priority without mutating input', () => {
  const items = [
    { id: '1', identifier: 'ENG-1', status: 'DONE', priority: 'URGENT' },
    { id: '2', identifier: 'ENG-2', status: 'TODO', priority: 'LOW' },
    { id: '3', identifier: 'ENG-3', status: 'IN_PROGRESS', priority: 'HIGH' },
    { id: '4', identifier: 'ENG-4', status: 'TODO', priority: 'URGENT' },
    { id: '5', identifier: 'ENG-5', status: 'CANCELED', priority: 'URGENT' },
    { id: '6', identifier: 'ENG-6', status: 'BACKLOG', priority: 'MEDIUM' },
  ]
  const sorted = sortSubIssues(items)
  assert.deepEqual(sorted.map(item => item.id), ['3', '4', '2', '6', '1', '5'])
  assert.equal(items[0].id, '1')
  assert.equal(isClosedSubIssue('DONE'), true)
  assert.equal(isClosedSubIssue('CANCELED'), true)
  assert.equal(isClosedSubIssue('IN_PROGRESS'), false)
})

test('subIssueProgress excludes canceled sub-issues from total', () => {
  const progress = subIssueProgress([
    { status: 'DONE' },
    { status: 'TODO' },
    { status: 'CANCELED' },
  ])
  assert.deepEqual(progress, { done: 1, total: 2, donePercent: 50 })
  assert.deepEqual(subIssueProgress([]), { done: 0, total: 0, donePercent: 0 })
})

test('sliceSubIssues switches to compact over 6 and collapses over 12', () => {
  const make = count => Array.from({ length: count }, (_, i) => ({ id: `${i + 1}`, identifier: `ENG-${i + 1}`, status: 'TODO', priority: 'MEDIUM' }))

  const one = sliceSubIssues(make(1))
  assert.equal(one.isCompact, false)
  assert.equal(one.canToggle, false)
  assert.equal(one.visible.length, 1)

  const three = sliceSubIssues(make(3))
  assert.equal(three.isCompact, false)
  assert.equal(three.visible.length, 3)

  const ten = sliceSubIssues(make(10))
  assert.equal(ten.isCompact, true)
  assert.equal(ten.canToggle, false)
  assert.equal(ten.visible.length, 10)

  const fifteenCollapsed = sliceSubIssues(make(15), false)
  assert.equal(fifteenCollapsed.isCompact, true)
  assert.equal(fifteenCollapsed.canToggle, true)
  assert.equal(fifteenCollapsed.visible.length, 8)
  assert.equal(fifteenCollapsed.hiddenCount, 7)

  const fifteenExpanded = sliceSubIssues(make(15), true)
  assert.equal(fifteenExpanded.visible.length, 15)
  assert.equal(fifteenExpanded.hiddenCount, 0)
})

test('buildConnectorPaths computes rounded SVG branches and handles 40 cards quickly', () => {
  const cards = Array.from({ length: 40 }, (_, i) => ({
    id: `c-${i}`,
    right: 320,
    centerY: 28 + i * 68,
  }))
  const parent = { left: 440, centerY: 1360 }
  const start = performance.now()
  const result = buildConnectorPaths(cards, parent)
  const elapsed = performance.now() - start

  assert.equal(result.trunkX, 380)
  assert.equal(result.branches.length, 40)
  assert.equal(result.stem, 'M 380 1360 L 440 1360')
  // One trunk; every card curves into it, turning toward the parent.
  assert.equal(result.trunk, 'M 380 36 L 380 2672')
  assert.equal(result.branches[0].d, 'M 320 28 L 372 28 Q 380 28 380 36')
  assert.equal(result.branches[1].d, 'M 320 96 L 372 96 Q 380 96 380 104')
  assert.equal(result.branches[39].d, 'M 320 2680 L 372 2680 Q 380 2680 380 2672')
  // The hover route goes all the way from the card to the parent's line.
  assert.equal(result.branches[0].route, 'M 320 28 L 372 28 Q 380 28 380 36 L 380 1360')
  assert.ok(elapsed < 50, `Expected <50ms for 40 cards, got ${elapsed}ms`)
})

test('buildConnectorPaths: one card level with the parent is a single straight line, with no trunk', () => {
  const result = buildConnectorPaths([{ id: 'a', right: 300, centerY: 40 }], { left: 420, centerY: 40 })
  assert.equal(result.trunk, '')
  assert.equal(result.branches[0].d, 'M 300 40 L 360 40')
  assert.equal(result.stem, 'M 360 40 L 420 40')
})

test('buildConnectorPaths: a parent above every card extends the trunk up to it', () => {
  const result = buildConnectorPaths([{ id: 'a', right: 300, centerY: 200 }, { id: 'b', right: 300, centerY: 268 }], { left: 420, centerY: 100 })
  assert.equal(result.branches[0].d, 'M 300 200 L 352 200 Q 360 200 360 192')
  assert.equal(result.branches[1].d, 'M 300 268 L 352 268 Q 360 268 360 260')
  assert.equal(result.trunk, 'M 360 100 L 360 260')
})
