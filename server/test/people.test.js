import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/db.js'
import { addIssue, admin, createFixtures, desMember, engMember, resetDatabase, startServer } from './helpers.js'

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

// Does real work through the API, the same way the app does, so the feed comes from what is recorded automatically.
async function doSomeWork(as, teamKey) {
  const created = await server.call('POST', '/api/issues', { as, body: { teamKey, title: 'Build login', status: 'TODO' } })
  const { identifier } = created.body
  await server.call('PATCH', `/api/issues/${identifier}`, { as, body: { status: 'DONE' } })
  await server.call('POST', `/api/issues/${identifier}/comments`, { as, body: { body: 'Shipped it' } })
  return identifier
}

test('a profile shows what the member did: created, changed and commented, newest first', async () => {
  const identifier = await doSomeWork(engMember, 'ENG')
  const response = await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: engMember })
  assert.equal(response.status, 200)
  assert.equal(response.body.name, 'Eng Person')
  assert.deepEqual(response.body.teams.map(team => team.key), ['ENG'])
  const kinds = response.body.events.map(event => event.kind)
  assert.deepEqual([...kinds].sort(), ['changed', 'commented', 'created'])
  assert.equal(kinds.at(-1), 'created')
  const done = response.body.events.find(event => event.kind === 'changed')
  assert.deepEqual([done.field, done.fromValue, done.toValue], ['status', 'TODO', 'DONE'])
  assert.equal(done.issue.identifier, identifier)
  assert.equal(response.body.events.find(event => event.kind === 'commented').body, 'Shipped it')
})

test('people in other teams cannot see a profile, and admins see everyone', async () => {
  await doSomeWork(engMember, 'ENG')
  const stranger = await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: desMember })
  assert.equal(stranger.status, 404)
  const asAdmin = await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: admin })
  assert.equal(asAdmin.status, 200)
  assert.equal(asAdmin.body.events.length, 3)
  const missing = await server.call('GET', '/api/people/not-an-id', { as: admin })
  assert.equal(missing.status, 404)
})

test('only the person and those who manage people see someone’s role', async () => {
  // A teammate who shares Engineering with Eng Person.
  const teammate = await prisma.user.create({ data: { email: 'teammate@test.example', name: 'Team Mate', roleId: 'role_admin' } })
  await prisma.teamMember.create({ data: { teamId: fixtures.eng.id, userId: teammate.id } })

  const asMember = await server.call('GET', `/api/people/${teammate.id}`, { as: engMember })
  assert.equal(asMember.status, 200)
  assert.equal(asMember.body.role, null, 'a member doesn’t see a teammate’s role')
  assert.equal((await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: engMember })).body.role.key, 'member', 'but sees their own')
  assert.equal((await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: admin })).body.role.key, 'member', 'and admins see everyone’s')
})

test('a profile only shows work in teams the viewer can see', async () => {
  await prisma.teamMember.create({ data: { teamId: fixtures.des.id, userId: fixtures.engUser.id } })
  await doSomeWork(engMember, 'DES')
  await prisma.teamMember.create({ data: { teamId: fixtures.eng.id, userId: fixtures.desUser.id } })
  await prisma.teamMember.delete({ where: { teamId_userId: { teamId: fixtures.des.id, userId: fixtures.desUser.id } } })
  const response = await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: desMember })
  assert.equal(response.status, 200)
  assert.deepEqual(response.body.events, [])
  assert.deepEqual(response.body.teams.map(team => team.key), ['ENG'])
})

test('momentum counts each member’s work today and this week', async () => {
  await doSomeWork(engMember, 'ENG')
  const today = new Date(Date.now() - 60000).toISOString()
  const response = await server.call('GET', `/api/activity/momentum?today=${encodeURIComponent(today)}`, { as: admin })
  assert.equal(response.status, 200)
  const row = response.body.members.find(member => member.name === 'Eng Person')
  assert.equal(row.name, 'Eng Person')
  assert.equal(row.actionsToday, 3)
  assert.equal(row.actionsThisWeek, 3)
  assert.equal(row.createdThisWeek, 1)
  assert.equal(row.doneThisWeek, 1)
  assert.equal(row.commentsThisWeek, 1)
  assert.ok(row.lastActiveAt)
  assert.equal(row.recent.length, 3)
  assert.deepEqual(row.daily, [0, 0, 0, 0, 0, 0, 3])

  const later = await server.call('GET', `/api/activity/momentum?today=${encodeURIComponent(new Date(Date.now() + 60000).toISOString())}`, { as: admin })
  const laterRow = later.body.members.find(member => member.name === 'Eng Person')
  assert.equal(laterRow.actionsToday, 0)
  assert.equal(laterRow.actionsThisWeek, 3)
  assert.deepEqual(laterRow.daily, [0, 0, 0, 0, 0, 3, 0])
})

test('only admins can see momentum, and a bad start time is a 400', async () => {
  const member = await server.call('GET', '/api/activity/momentum', { as: engMember })
  assert.equal(member.status, 403)
  const bad = await server.call('GET', '/api/activity/momentum?today=nope', { as: admin })
  assert.equal(bad.status, 400)
})

test('my activity: totals count everything in the period, even past the 500 events sent', async () => {
  const me = fixtures.engUser
  const issue = await addIssue(fixtures.eng, me, { title: 'Busy', status: 'TODO' })
  const now = Date.now()
  const changes = Array.from({ length: 520 }, (_, index) => ({
    issueId: issue.id,
    actorId: me.id,
    field: index % 4 === 0 ? 'status' : 'priority',
    fromValue: 'TODO',
    toValue: index % 4 === 0 ? 'DONE' : 'HIGH',
    createdAt: new Date(now - index * 1000),
  }))
  await prisma.issueActivity.createMany({ data: changes })
  await prisma.comment.createMany({ data: [1, 2, 3].map(n => ({ issueId: issue.id, authorId: me.id, body: `Note ${n}` })) })

  const response = await server.call('GET', `/api/people/${me.id}`, { as: engMember })
  assert.equal(response.status, 200)
  assert.equal(response.body.events.length, 500)
  // 520 changes + the "created" entry + 3 comments; 130 of the changes moved it to Done.
  assert.deepEqual(response.body.counts, { actions: 524, completed: 130, created: 1, comments: 3, updates: 391 })
})

test('my activity: the start of the period comes from the page, so only whole days are shown', async () => {
  const me = fixtures.engUser
  const issue = await addIssue(fixtures.eng, me, { title: 'Old and new', status: 'TODO' })
  const start = new Date(Date.now() - 13 * 86400000)
  start.setUTCHours(0, 0, 0, 0)
  await prisma.issueActivity.createMany({
    data: [
      { issueId: issue.id, actorId: me.id, field: 'title', fromValue: 'A', toValue: 'Before', createdAt: new Date(start.getTime() - 60000) },
      { issueId: issue.id, actorId: me.id, field: 'title', fromValue: 'B', toValue: 'After', createdAt: new Date(start.getTime() + 60000) },
    ],
  })
  const response = await server.call('GET', `/api/people/${me.id}?since=${encodeURIComponent(start.toISOString())}`, { as: engMember })
  assert.equal(response.status, 200)
  const titles = response.body.events.filter(event => event.field === 'title').map(event => event.toValue)
  assert.deepEqual(titles, ['After'])
  assert.equal(response.body.counts.actions, response.body.events.length)
  const tooOld = await server.call('GET', `/api/people/${me.id}?since=${encodeURIComponent(new Date(Date.now() - 40 * 86400000).toISOString())}`, { as: engMember })
  assert.equal(tooOld.status, 400)
})

test('my activity: totals only count work in teams the viewer can see', async () => {
  await prisma.teamMember.create({ data: { teamId: fixtures.des.id, userId: fixtures.engUser.id } })
  await addIssue(fixtures.eng, fixtures.engUser, { title: 'Eng', status: 'TODO' })
  await addIssue(fixtures.des, fixtures.engUser, { title: 'Des', status: 'TODO' })
  const mate = await prisma.user.create({ data: { email: 'mate@test.example', name: 'Team Mate' } })
  await prisma.teamMember.create({ data: { teamId: fixtures.eng.id, userId: mate.id } })
  const asMate = await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: 'mate@test.example' })
  assert.equal(asMate.body.counts.actions, 1)
  const asSelf = await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: engMember })
  assert.equal(asSelf.body.counts.actions, 2)
})
