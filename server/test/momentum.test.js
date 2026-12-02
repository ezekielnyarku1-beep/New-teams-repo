import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/db.js'
import { admin, createFixtures, desMember, engMember, resetDatabase, startServer } from './helpers.js'

let server
let fixtures

before(async () => {
  server = await startServer()
})

beforeEach(async () => {
  await resetDatabase()
  fixtures = await createFixtures()
})

after(async () => {
  await server.close()
  await prisma.$disconnect()
})

async function newIssue(as, teamKey = 'ENG', title = 'Build login') {
  const created = await server.call('POST', '/api/issues', { as, body: { teamKey, title, status: 'TODO' } })
  assert.equal(created.status, 201)
  return created.body.identifier
}

const profile = (as, userId) => server.call('GET', `/api/people/${userId}`, { as })

test('deleting an issue keeps everyone’s work on it in their activity, and records the deletion', async () => {
  const identifier = await newIssue(engMember)
  await server.call('PATCH', `/api/issues/${identifier}`, { as: engMember, body: { status: 'DONE' } })
  await server.call('POST', `/api/issues/${identifier}/comments`, { as: engMember, body: { body: 'Shipped it' } })
  const before = await profile(admin, fixtures.engUser.id)

  assert.equal((await server.call('DELETE', `/api/issues/${identifier}`, { as: admin })).status, 204)

  const after = await profile(admin, fixtures.engUser.id)
  assert.deepEqual(after.body.counts, before.body.counts)
  assert.equal(after.body.events.length, 3)
  for (const event of after.body.events) {
    assert.deepEqual(event.issue, { identifier, title: 'Build login', status: null, deleted: true })
  }
  const deleter = await profile(admin, fixtures.adminUser.id)
  const deletion = deleter.body.events.find(event => event.field === 'deleted')
  assert.equal(deletion.issue.identifier, identifier)

  // Still only visible to people who can see the team it was in.
  const des = await profile(desMember, fixtures.desUser.id)
  assert.equal(des.body.events.length, 0)
})

test('a deleted comment still counts for its author but its text is gone; edits are recorded', async () => {
  const identifier = await newIssue(engMember)
  const comment = await server.call('POST', `/api/issues/${identifier}/comments`, { as: engMember, body: { body: 'First try' } })
  const edited = await server.call('PATCH', `/api/issues/${identifier}/comments/${comment.body.id}`, { as: engMember, body: { body: 'Second try' } })
  assert.equal(edited.status, 200)
  assert.equal(edited.body.body, 'Second try')

  let feed = await profile(engMember, fixtures.engUser.id)
  assert.ok(feed.body.events.some(event => event.field === 'comment'))

  assert.equal((await server.call('DELETE', `/api/issues/${identifier}/comments/${comment.body.id}`, { as: engMember })).status, 204)
  const issue = await server.call('GET', `/api/issues/${identifier}`, { as: engMember })
  assert.equal(issue.body.comments.length, 0)
  assert.equal((await server.call('DELETE', `/api/issues/${identifier}/comments/${comment.body.id}`, { as: engMember })).status, 404)

  feed = await profile(engMember, fixtures.engUser.id)
  const commented = feed.body.events.find(event => event.kind === 'commented')
  assert.equal(commented.deleted, true)
  assert.equal(commented.body, null)
  assert.equal(feed.body.counts.comments, 1)
})

test('progress can be set from 0 to 100 and each change shows in activity', async () => {
  const identifier = await newIssue(engMember)
  const set = await server.call('PATCH', `/api/issues/${identifier}`, { as: engMember, body: { progress: 40 } })
  assert.equal(set.status, 200)
  assert.equal(set.body.progress, 40)
  for (const bad of [101, -1, 12.5, '50']) {
    assert.equal((await server.call('PATCH', `/api/issues/${identifier}`, { as: engMember, body: { progress: bad } })).status, 400)
  }
  const cleared = await server.call('PATCH', `/api/issues/${identifier}`, { as: engMember, body: { progress: null } })
  assert.equal(cleared.body.progress, null)

  const feed = await profile(engMember, fixtures.engUser.id)
  const changes = feed.body.events.filter(event => event.field === 'progress').map(event => [event.fromValue, event.toValue])
  assert.deepEqual(changes, [['40', null], [null, '40']])
})

test('the latest-activity time moves whenever someone does something', async () => {
  const empty = await server.call('GET', '/api/activity/latest', { as: engMember })
  assert.equal(empty.status, 200)
  assert.equal(empty.body.at, null)

  const identifier = await newIssue(engMember)
  const first = (await server.call('GET', '/api/activity/latest', { as: desMember })).body.at
  assert.ok(first)
  await new Promise(resolve => setTimeout(resolve, 5))
  await server.call('POST', `/api/issues/${identifier}/comments`, { as: engMember, body: { body: 'Hi' } })
  const second = (await server.call('GET', '/api/activity/latest', { as: desMember })).body.at
  assert.ok(second > first)
})

test('workspace momentum shows each person once across all teams, for admins only', async () => {
  await prisma.teamMember.create({ data: { teamId: fixtures.des.id, userId: fixtures.engUser.id } })
  await newIssue(engMember, 'ENG', 'One')
  await newIssue(engMember, 'DES', 'Two')

  assert.equal((await server.call('GET', '/api/activity/momentum', { as: engMember })).status, 403)
  const response = await server.call('GET', '/api/activity/momentum', { as: admin })
  assert.equal(response.status, 200)
  assert.equal(response.body.team, null)
  const eng = response.body.members.filter(member => member.id === fixtures.engUser.id)
  assert.equal(eng.length, 1)
  assert.equal(eng[0].actionsThisWeek, 2)
  assert.equal(eng[0].createdThisWeek, 2)
})
