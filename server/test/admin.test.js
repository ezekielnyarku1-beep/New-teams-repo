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

// The audit log also lists work on issues; these tests are about what admins changed.
const adminEntries = async () => (await server.call('GET', '/api/admin/audit', { as: admin })).body.filter(entry => entry.kind === 'admin')
const auditActions = async () => (await adminEntries()).map(entry => entry.action)

test('only admins can archive a team, which hides it and its issues until it is restored', async () => {
  await addIssue(fixtures.eng, fixtures.engUser, { title: 'Hidden with the team', status: 'TODO' })
  const denied = await server.call('POST', '/api/teams/ENG/archive', { as: engMember })
  assert.equal(denied.status, 403)

  const archived = await server.call('POST', '/api/teams/ENG/archive', { as: admin })
  assert.equal(archived.status, 200)
  const adminTeams = await server.call('GET', '/api/teams', { as: admin })
  assert.deepEqual(adminTeams.body.map(team => team.key), ['DES'])
  assert.equal((await server.call('GET', '/api/teams', { as: engMember })).body.length, 0)
  assert.equal((await server.call('GET', '/api/issues/ENG-1', { as: admin })).status, 404)
  const list = await server.call('GET', '/api/admin/archived', { as: admin })
  assert.deepEqual(list.body.teams.map(team => team.key), ['ENG'])
  assert.equal((await server.call('GET', '/api/admin/archived', { as: engMember })).status, 403)

  const restored = await server.call('POST', '/api/teams/ENG/restore', { as: admin })
  assert.equal(restored.status, 200)
  assert.equal((await server.call('GET', '/api/issues/ENG-1', { as: engMember })).status, 200)
  assert.equal((await server.call('POST', '/api/teams/ENG/restore', { as: admin })).status, 404)
  assert.deepEqual(await auditActions(), ['team.restored', 'team.archived'])
})

test('deleting a project is permanent, keeps its issues and is recorded in the audit log', async () => {
  const issue = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Outlives its project', status: 'TODO', projectId: fixtures.engProject.id })
  const path = `/api/projects/${fixtures.engProject.id}`
  assert.equal((await server.call('DELETE', path, { as: engMember })).status, 403)
  assert.equal((await server.call('DELETE', path, { as: admin })).status, 204)

  assert.equal((await server.call('GET', path, { as: admin })).status, 404)
  assert.deepEqual((await server.call('GET', '/api/projects?team=ENG', { as: engMember })).body, [])
  const kept = await server.call('GET', `/api/issues/ENG-${issue.number}`, { as: engMember })
  assert.equal(kept.status, 200)
  assert.equal(kept.body.project, null)
  assert.equal((await server.call('DELETE', path, { as: admin })).status, 404)
  const [entry] = await adminEntries()
  assert.equal(entry.action, 'project.deleted')
  assert.equal(entry.summary, 'Deleted project Eng project in Engineering (1 issue kept, no longer in a project)')
})

test('a deactivated person is removed from their teams and cannot use the app until reactivated', async () => {
  const self = await server.call('POST', `/api/users/${fixtures.adminUser.id}/deactivate`, { as: admin })
  assert.equal(self.status, 400)
  assert.equal((await server.call('POST', `/api/users/${fixtures.desUser.id}/deactivate`, { as: engMember })).status, 403)

  const deactivated = await server.call('POST', `/api/users/${fixtures.engUser.id}/deactivate`, { as: admin })
  assert.equal(deactivated.status, 200)
  assert.ok(deactivated.body.deactivatedAt)
  assert.deepEqual(deactivated.body.teams, [])
  const blocked = await server.call('GET', '/api/me', { as: engMember })
  assert.equal(blocked.status, 403)
  const readd = await server.call('POST', '/api/teams/ENG/members', { as: admin, body: { userId: fixtures.engUser.id } })
  assert.equal(readd.status, 400)
  assert.equal((await server.call('POST', `/api/users/${fixtures.engUser.id}/deactivate`, { as: admin })).status, 409)

  const reactivated = await server.call('POST', `/api/users/${fixtures.engUser.id}/reactivate`, { as: admin })
  assert.equal(reactivated.body.deactivatedAt, null)
  assert.equal((await server.call('GET', '/api/me', { as: engMember })).status, 200)
  assert.deepEqual(await auditActions(), ['user.reactivated', 'user.deactivated'])
})

test('deactivating someone unassigns their issues and records it in each issue’s history', async () => {
  const issue = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Assigned work', status: 'TODO', assigneeId: fixtures.engUser.id })
  const deactivated = await server.call('POST', `/api/users/${fixtures.engUser.id}/deactivate`, { as: admin })
  assert.equal(deactivated.status, 200)
  const after = await prisma.issue.findUnique({ where: { id: issue.id } })
  assert.equal(after.assigneeId, null)
  const history = await prisma.issueActivity.findFirst({ where: { issueId: issue.id, field: 'assignee' } })
  assert.equal(history.fromValue, 'Eng Person')
  assert.equal(history.toValue, null)
  assert.equal(history.actorId, fixtures.adminUser.id)
})

test('the last active admin cannot be deactivated or demoted', async () => {
  const second = await prisma.user.create({ data: { email: 'second@test.example', name: 'Second Admin', roleId: 'role_owner' } })
  const first = await server.call('POST', `/api/users/${fixtures.adminUser.id}/deactivate`, { as: 'second@test.example' })
  assert.equal(first.status, 200)
  const demote = await server.call('PATCH', `/api/users/${second.id}`, { as: 'second@test.example', body: { roleId: 'role_member' } })
  assert.equal(demote.status, 400)
})

test('nobody can change their own role, but an owner can change an admin’s', async () => {
  await prisma.user.create({ data: { email: 'second@test.example', name: 'Second Admin', roleId: 'role_owner' } })
  const self = await server.call('PATCH', `/api/users/${fixtures.adminUser.id}`, { as: admin, body: { roleId: 'role_member' } })
  assert.equal(self.status, 400)
  assert.equal(self.body.error, 'You can’t change your own role. Ask someone else who manages people.')
  const byOther = await server.call('PATCH', `/api/users/${fixtures.adminUser.id}`, { as: 'second@test.example', body: { roleId: 'role_member' } })
  assert.equal(byOther.status, 200)
  assert.equal(byOther.body.role.key, 'member')
})

test('only admins can delete a label, which takes it off every issue', async () => {
  const issue = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Tagged', status: 'TODO', labelIds: [fixtures.bug.id] })
  assert.equal((await server.call('DELETE', `/api/labels/${fixtures.bug.id}`, { as: engMember })).status, 403)
  const deleted = await server.call('DELETE', `/api/labels/${fixtures.bug.id}`, { as: admin })
  assert.equal(deleted.status, 204)
  const read = await server.call('GET', `/api/issues/ENG-${issue.number}`, { as: engMember })
  assert.deepEqual(read.body.labels, [])
  const [entry] = await adminEntries()
  assert.equal(entry.summary, 'Deleted label Bug (removed from 1 issue)')
  assert.equal(entry.actor.name, 'Admin Person')
})

test('authors edit and delete their own comments; admins can delete anyone’s', async () => {
  const issue = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Discussed', status: 'TODO' })
  const path = `/api/issues/ENG-${issue.number}/comments`
  const written = await server.call('POST', path, { as: engMember, body: { body: 'First draft' } })
  const commentPath = `${path}/${written.body.id}`

  assert.equal((await server.call('PATCH', commentPath, { as: admin, body: { body: 'Not mine' } })).status, 403)
  const edited = await server.call('PATCH', commentPath, { as: engMember, body: { body: 'Second draft' } })
  assert.equal(edited.body.body, 'Second draft')
  assert.equal((await server.call('DELETE', commentPath, { as: desMember })).status, 404)

  const removed = await server.call('DELETE', commentPath, { as: admin })
  assert.equal(removed.status, 204)
  const read = await server.call('GET', `/api/issues/ENG-${issue.number}`, { as: engMember })
  assert.deepEqual(read.body.comments, [])
  assert.deepEqual(await auditActions(), ['comment.deleted'])

  const own = await server.call('POST', path, { as: engMember, body: { body: 'Mine to remove' } })
  assert.equal((await server.call('DELETE', `${path}/${own.body.id}`, { as: engMember })).status, 204)
  assert.deepEqual(await auditActions(), ['comment.deleted'])
})

test('the audit log needs audit.view and lists the newest actions first', async () => {
  assert.equal((await server.call('GET', '/api/admin/audit', { as: engMember })).status, 403)
  await server.call('PATCH', `/api/users/${fixtures.engUser.id}`, { as: admin, body: { roleId: 'role_admin' } })
  await server.call('POST', '/api/teams', { as: admin, body: { key: 'OPS', name: 'Operations' } })
  const entries = await adminEntries()
  assert.deepEqual(entries.map(entry => entry.summary), ['Created team Operations (OPS)', 'Changed Eng Person’s role from Member to Admin'])
})

test('the audit log also lists everyone’s work on issues, with who did it', async () => {
  const created = await server.call('POST', '/api/issues', { as: engMember, body: { teamKey: 'ENG', title: 'Logged work', status: 'TODO' } })
  assert.equal(created.status, 201)
  const path = `/api/issues/${created.body.identifier}`
  await server.call('PATCH', path, { as: engMember, body: { status: 'DONE' } })
  await server.call('POST', `${path}/comments`, { as: engMember, body: { body: 'Shipped it' } })
  await server.call('POST', '/api/teams', { as: admin, body: { key: 'OPS', name: 'Operations' } })

  const entries = (await server.call('GET', '/api/admin/audit', { as: admin })).body
  assert.deepEqual(entries.map(entry => entry.action), ['team.created', 'comment.added', 'issue.completed', 'issue.created'])
  const comment = entries.find(entry => entry.action === 'comment.added')
  assert.equal(comment.kind, 'activity')
  assert.equal(comment.actor.name, 'Eng Person')
  assert.equal(comment.body, 'Shipped it')
  assert.equal(comment.issue.identifier, created.body.identifier)
})
