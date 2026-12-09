import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  auditActors,
  auditCategoryCounts,
  auditEntriesToCsv,
  describeAuditAction,
  filterAuditEntries,
  summarizeAuditEntries,
} from '../src/lib/auditLog.js'

const sample = [
  {
    id: '1',
    action: 'user.role',
    summary: 'Changed Ada’s role to Admin',
    createdAt: '2026-12-01T12:00:00.000Z',
    actor: { id: 'u1', name: 'Grace Hopper' },
  },
  {
    id: '2',
    action: 'team.archived',
    summary: 'Archived team Operations (OPS)',
    createdAt: '2026-12-01T08:00:00.000Z',
    actor: { id: 'u2', name: 'Alan Turing' },
  },
  {
    id: '3',
    action: 'issue.deleted',
    summary: 'Deleted issue ENG-12: =SUM(A1)',
    createdAt: '2026-11-29T10:00:00.000Z',
    actor: { id: 'u1', name: 'Grace Hopper' },
  },
]

test('describeAuditAction maps known actions and formats unknown ones cleanly', () => {
  assert.deepEqual(describeAuditAction('team.archived'), {
    category: 'teams',
    label: 'Team archived',
    tone: 'destructive',
  })
  assert.deepEqual(describeAuditAction('custom.event_name'), {
    category: 'workspace',
    label: 'Custom event name',
    tone: 'neutral',
  })
})

test('auditActors lists distinct actors sorted by name and counts cover categories', () => {
  assert.deepEqual(auditActors(sample).map(actor => actor.name), ['Alan Turing', 'Grace Hopper'])
  const counts = auditCategoryCounts(sample)
  assert.equal(counts.all, 3)
  assert.equal(counts.people, 1)
  assert.equal(counts.teams, 1)
  assert.equal(counts.moderation, 1)
  assert.equal(counts.work, 0)
})

test('filterAuditEntries combines query, category, actor, and destructive filters', () => {
  assert.equal(filterAuditEntries(sample, {}).length, 3)
  assert.deepEqual(filterAuditEntries(sample, { query: 'ops' }).map(entry => entry.id), ['2'])
  assert.deepEqual(filterAuditEntries(sample, { actorId: 'u1', destructiveOnly: true }).map(entry => entry.id), ['3'])
  assert.deepEqual(filterAuditEntries(sample, { category: 'people', query: 'grace' }).map(entry => entry.id), ['1'])
})

test('summarizeAuditEntries counts recent and destructive events', () => {
  const now = new Date('2026-12-01T13:00:00.000Z').getTime()
  assert.deepEqual(summarizeAuditEntries(sample, now), {
    total: 3,
    actors: 2,
    last24h: 2,
    destructive: 2,
  })
})

test('auditEntriesToCsv exports readable columns and neutralizes formula cells', () => {
  const csv = auditEntriesToCsv([sample[2]])
  const lines = csv.split('\r\n')
  assert.equal(lines[0], 'Timestamp,Action,Category,Severity,Actor,Summary')
  assert.equal(lines[1], '2026-11-29T10:00:00.000Z,Issue deleted,Moderation,Destructive,Grace Hopper,Deleted issue ENG-12: =SUM(A1)')
})

test('work on issues gets a summary in the words of an issue history, and its own areas', async () => {
  const { withAuditSummaries } = await import('../src/lib/auditLog.js')
  const issue = { identifier: 'ENG-4', title: 'Fix login', deleted: false }
  const actor = { id: 'u3', name: 'Ada' }
  const entries = withAuditSummaries([
    { id: 'a', kind: 'activity', action: 'issue.completed', field: 'status', fromValue: 'TODO', toValue: 'DONE', issue, actor, createdAt: '2026-12-01T10:00:00.000Z' },
    { id: 'b', kind: 'activity', action: 'issue.updated', field: 'priority', fromValue: 'LOW', toValue: 'HIGH', issue, actor, createdAt: '2026-12-01T09:00:00.000Z' },
    { id: 'c', kind: 'activity', action: 'comment.added', body: 'Looks good', deleted: false, issue, actor, createdAt: '2026-12-01T08:00:00.000Z' },
    { id: 'd', kind: 'admin', action: 'team.created', summary: 'Created team Operations (OPS)', actor, createdAt: '2026-12-01T07:00:00.000Z' },
  ])
  assert.deepEqual(entries.map(entry => entry.summary), [
    'Completed ENG-4 · Fix login',
    'Changed priority on ENG-4 from Low to High · Fix login',
    'Commented on ENG-4 · Fix login',
    'Created team Operations (OPS)',
  ])
  const counts = auditCategoryCounts(entries)
  assert.equal(counts.issues, 2)
  assert.equal(counts.comments, 1)
  assert.equal(counts.teams, 1)
  assert.deepEqual(filterAuditEntries(entries, { query: 'looks good' }).map(entry => entry.id), ['c'])
})
