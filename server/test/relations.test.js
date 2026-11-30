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

const key = issue => `ENG-${issue.number}`
const detail = (identifier, as = engMember) => server.call('GET', `/api/issues/${identifier}`, { as })

test('sub-issues: create under a parent, see them on the parent with a done count', async () => {
  const parent = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Launch', status: 'TODO' })
  for (const [title, status] of [['Write copy', 'DONE'], ['Design page', 'IN_PROGRESS']]) {
    const created = await server.call('POST', '/api/issues', { as: engMember, body: { teamKey: 'ENG', title, status, parentId: parent.id } })
    assert.equal(created.status, 201)
    assert.equal(created.body.parent.identifier, key(parent))
  }

  const { body } = await detail(key(parent))
  assert.deepEqual(body.children.map(child => child.title), ['Write copy', 'Design page'])
  assert.deepEqual(body.subIssues, { total: 2, done: 1 })

  const list = await server.call('GET', '/api/issues?team=ENG', { as: engMember })
  assert.deepEqual(list.body.find(issue => issue.id === parent.id).subIssues, { total: 2, done: 1 })
})

test('sub-issues: the parent must be in the same team, and loops are refused', async () => {
  const parent = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Parent', status: 'TODO' })
  const child = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Child', status: 'TODO', parentId: parent.id })
  const grandchild = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Grandchild', status: 'TODO', parentId: child.id })
  const design = await addIssue(fixtures.des, fixtures.desUser, { title: 'Design work', status: 'TODO' })

  const otherTeam = await server.call('POST', '/api/issues', { as: admin, body: { teamKey: 'ENG', title: 'Wrong', status: 'TODO', parentId: design.id } })
  assert.equal(otherTeam.status, 400)
  const self = await server.call('PATCH', `/api/issues/${key(parent)}`, { as: engMember, body: { parentId: parent.id } })
  assert.equal(self.status, 400)
  const loop = await server.call('PATCH', `/api/issues/${key(parent)}`, { as: engMember, body: { parentId: grandchild.id } })
  assert.equal(loop.status, 400)
  assert.match(loop.body.error, /own sub-issues/)
})

test('sub-issues: changing the parent is in the history, and deleting a parent keeps its sub-issues', async () => {
  const first = await addIssue(fixtures.eng, fixtures.engUser, { title: 'First parent', status: 'TODO' })
  const child = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Child', status: 'TODO' })

  const moved = await server.call('PATCH', `/api/issues/${key(child)}`, { as: engMember, body: { parentId: first.id } })
  assert.equal(moved.status, 200)
  const history = (await detail(key(child))).body.activity.find(entry => entry.field === 'parent')
  assert.deepEqual([history.fromValue, history.toValue], [null, key(first)])

  assert.equal((await server.call('DELETE', `/api/issues/${key(first)}`, { as: admin })).status, 204)
  const after = await detail(key(child))
  assert.equal(after.status, 200)
  assert.equal(after.body.parent, null)
})

test('blocked by: link, see the blocked flag until the blocker is done, then unlink', async () => {
  const blocker = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Approve design', status: 'TODO' })
  const blocked = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Build page', status: 'TODO' })

  const linked = await server.call('POST', `/api/issues/${key(blocked)}/blocked-by`, { as: engMember, body: { identifier: key(blocker).toLowerCase() } })
  assert.equal(linked.status, 201)
  assert.deepEqual(linked.body.blockedBy.map(issue => issue.identifier), [key(blocker)])
  assert.equal(linked.body.blocked, true)
  assert.deepEqual((await detail(key(blocker))).body.blocking.map(issue => issue.identifier), [key(blocked)])

  const again = await server.call('POST', `/api/issues/${key(blocked)}/blocked-by`, { as: engMember, body: { identifier: key(blocker) } })
  assert.equal(again.status, 200)
  assert.equal(again.body.blockedBy.length, 1)

  await server.call('PATCH', `/api/issues/${key(blocker)}`, { as: engMember, body: { status: 'DONE' } })
  const list = await server.call('GET', '/api/issues?team=ENG', { as: engMember })
  assert.equal(list.body.find(issue => issue.id === blocked.id).blocked, false)

  const unlinked = await server.call('DELETE', `/api/issues/${key(blocked)}/blocked-by/${key(blocker)}`, { as: engMember })
  assert.equal(unlinked.status, 200)
  assert.deepEqual(unlinked.body.blockedBy, [])
  const entries = unlinked.body.activity.filter(entry => entry.field === 'blockedBy')
  assert.deepEqual(entries.map(entry => [entry.fromValue, entry.toValue]), [[null, key(blocker)], [key(blocker), null]])
})

test('blocked by: no self-blocking, no two issues blocking each other, and only issues you can see', async () => {
  const one = await addIssue(fixtures.eng, fixtures.engUser, { title: 'One', status: 'TODO' })
  const two = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Two', status: 'TODO' })
  const design = await addIssue(fixtures.des, fixtures.desUser, { title: 'Design work', status: 'TODO' })
  const link = (target, identifier, as = engMember) => server.call('POST', `/api/issues/${key(target)}/blocked-by`, { as, body: { identifier } })

  assert.equal((await link(one, key(one))).status, 400)
  assert.equal((await link(two, key(one))).status, 201)
  const reverse = await link(one, key(two))
  assert.equal(reverse.status, 400)
  assert.match(reverse.body.error, /already blocked by this issue/)
  assert.equal((await link(one, `DES-${design.number}`)).status, 404)
  assert.equal((await link(one, `DES-${design.number}`, admin)).status, 201)
})

test('mentions: "@Name" notifies a team member once, as a mention instead of a comment', async () => {
  await prisma.teamMember.create({ data: { teamId: fixtures.eng.id, userId: fixtures.adminUser.id } })
  const issue = await addIssue(fixtures.eng, fixtures.adminUser, { title: 'Talk', status: 'TODO', assigneeId: fixtures.engUser.id })
  const posted = await server.call('POST', `/api/issues/${key(issue)}/comments`, { as: admin, body: { body: 'Can you take a look, @eng person? Thanks, @Des Person.' } })
  assert.equal(posted.status, 201)

  const engInbox = (await server.call('GET', '/api/notifications', { as: engMember })).body.notifications
  assert.deepEqual(engInbox.map(item => item.type), ['MENTIONED'])
  const desInbox = (await server.call('GET', '/api/notifications', { as: desMember })).body.notifications
  assert.deepEqual(desInbox, [], 'people outside the team are not notified')

  await server.call('POST', `/api/issues/${key(issue)}/comments`, { as: engMember, body: { body: 'On it @Admin Person' } })
  const adminInbox = (await server.call('GET', '/api/notifications', { as: admin })).body.notifications
  assert.deepEqual(adminInbox.map(item => item.type), ['MENTIONED'])
})

test('blocked by: issues from teams you cannot see are left out of the issue page and its history', async () => {
  const work = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Eng work', status: 'TODO' })
  const secret = await addIssue(fixtures.des, fixtures.desUser, { title: 'Secret design work', status: 'TODO' })
  const secretKey = `DES-${secret.number}`
  const linked = await server.call('POST', `/api/issues/${key(work)}/blocked-by`, { as: admin, body: { identifier: secretKey } })
  assert.equal(linked.status, 201)
  assert.deepEqual(linked.body.blockedBy.map(issue => issue.identifier), [secretKey], 'admins see every team')

  const asEng = await detail(key(work))
  assert.equal(asEng.status, 200)
  assert.deepEqual(asEng.body.blockedBy, [])
  assert.equal(asEng.body.hiddenBlockerCount, 1)
  assert.equal(asEng.body.blocked, true)
  const entry = asEng.body.activity.find(item => item.field === 'blockedBy')
  assert.equal(entry.toValue, 'an issue in another team')
  assert.doesNotMatch(JSON.stringify(asEng.body), /Secret design work|DES-/)

  const asDes = await detail(secretKey, desMember)
  assert.deepEqual(asDes.body.blocking, [], 'the other side does not see the hidden issue either')

  // Once the hidden blocker is done it no longer blocks, matching the issue list.
  await prisma.issue.update({ where: { id: secret.id }, data: { status: 'DONE' } })
  const afterDone = await detail(key(work))
  assert.equal(afterDone.body.hiddenBlockerCount, 0)
  assert.equal(afterDone.body.blocked, false)
  const list = await server.call('GET', '/api/issues?team=ENG', { as: engMember })
  assert.equal(list.body.find(issue => issue.identifier === key(work)).blocked, false)
})

test('blocked by: a profile does not name blockers from teams the viewer cannot see', async () => {
  const teammate = await prisma.user.create({ data: { email: 'mate@test.example', name: 'Team Mate' } })
  await prisma.teamMember.create({ data: { teamId: fixtures.eng.id, userId: teammate.id } })
  await prisma.teamMember.create({ data: { teamId: fixtures.des.id, userId: fixtures.engUser.id } })
  const work = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Eng work', status: 'TODO' })
  const secret = await addIssue(fixtures.des, fixtures.desUser, { title: 'Design work', status: 'TODO' })
  const linked = await server.call('POST', `/api/issues/${key(work)}/blocked-by`, { as: engMember, body: { identifier: `DES-${secret.number}` } })
  assert.equal(linked.status, 201)

  const profile = await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: 'mate@test.example' })
  assert.equal(profile.status, 200)
  const entry = profile.body.events.find(event => event.field === 'blockedBy')
  assert.equal(entry.toValue, 'an issue in another team')
  const own = await server.call('GET', `/api/people/${fixtures.engUser.id}`, { as: engMember })
  assert.equal(own.body.events.find(event => event.field === 'blockedBy').toValue, `DES-${secret.number}`)
})

test('blocked by: linking two issues both ways at the same moment lets only one link in', async () => {
  for (let round = 0; round < 5; round++) {
    const one = await addIssue(fixtures.eng, fixtures.engUser, { title: `One ${round}`, status: 'TODO' })
    const two = await addIssue(fixtures.eng, fixtures.engUser, { title: `Two ${round}`, status: 'TODO' })
    const link = (target, blocker) => server.call('POST', `/api/issues/${key(target)}/blocked-by`, { as: engMember, body: { identifier: key(blocker) } })
    const results = await Promise.all([link(one, two), link(two, one)])
    assert.deepEqual(results.map(result => result.status).sort(), [201, 400])
    const links = await prisma.issueBlock.count({ where: { blockerId: { in: [one.id, two.id] } } })
    assert.equal(links, 1)
  }
})

test('blocked by: the same link sent twice at once is saved once, and neither request fails', async () => {
  const one = await addIssue(fixtures.eng, fixtures.engUser, { title: 'One', status: 'TODO' })
  const two = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Two', status: 'TODO' })
  const link = () => server.call('POST', `/api/issues/${key(one)}/blocked-by`, { as: engMember, body: { identifier: key(two) } })
  const results = await Promise.all([link(), link()])
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201])
  assert.equal(await prisma.issueBlock.count({ where: { blockedId: one.id } }), 1)
  assert.equal(await prisma.issueActivity.count({ where: { issueId: one.id, field: 'blockedBy' } }), 1)
})
