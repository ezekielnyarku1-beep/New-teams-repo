import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/db.js'
import { addIssue, admin, createFixtures, desMember, engMember, resetDatabase, startServer } from './helpers.js'

let server
let fixtures
let engIssue

before(async () => {
  server = await startServer()
})
beforeEach(async () => {
  await resetDatabase()
  fixtures = await createFixtures()
  engIssue = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Eng work', status: 'TODO' })
  await addIssue(fixtures.des, fixtures.desUser, { title: 'Design work', status: 'TODO' })
})
after(async () => { await server?.close(); await prisma.$disconnect() })

const identifier = issue => `ENG-${issue.number}`
const createRole = (body, as = admin) => server.call('POST', '/api/roles', { as, body })
const editRole = (id, body, as = admin) => server.call('PATCH', `/api/roles/${id}`, { as, body })
const giveRole = (user, roleId, as = admin) => server.call('PATCH', `/api/users/${user.id}`, { as, body: { roleId } })
const auditSummaries = async () => (await server.call('GET', '/api/admin/audit', { as: admin })).body.map(entry => entry.summary)

test('roles list the built-in ones first, and only people who manage roles change them', async () => {
  const list = await server.call('GET', '/api/roles', { as: admin })
  assert.equal(list.status, 200)
  assert.deepEqual(list.body.map(role => role.name), ['Super admin', 'Admin', 'Lead', 'Member', 'Viewer', 'Auditor'])
  const member = list.body.find(role => role.key === 'member')
  assert.equal(member.isDefault, true)
  assert.equal(member.memberCount, 2)
  assert.equal(list.body.find(role => role.key === 'owner').locked, true)

  assert.equal((await server.call('GET', '/api/roles', { as: engMember })).status, 403)
  assert.equal((await createRole({ name: 'Sneaky', permissions: ['issue.view'] }, engMember)).status, 403)
})

test('a new role must make sense', async () => {
  assert.equal((await createRole({ name: '', permissions: ['issue.view'] })).status, 400)
  assert.equal((await createRole({ name: 'Odd', permissions: ['fly'] })).status, 400)
  assert.equal((await createRole({ name: 'Odd', permissions: 'issue.view' })).status, 400)
  assert.equal((await createRole({ name: 'Nothing', permissions: [] })).status, 400, 'a role must allow something')
  assert.equal((await createRole({ name: 'viewer', permissions: ['issue.view'] })).status, 409, 'names never repeat, built-in ones included')

  // Creating issues without seeing them makes no sense, so it is dropped.
  const created = await createRole({ name: 'Reporter', description: 'Files bugs', permissions: ['issue.create', 'audit.view'] })
  assert.equal(created.status, 201)
  assert.deepEqual(created.body.permissions, ['audit.view'])
  assert.equal(created.body.builtIn, false)
})

test('a role with only the audit log sees nothing else', async () => {
  const auditor = await createRole({ name: 'Log reader', permissions: ['audit.view'] })
  assert.equal((await giveRole(fixtures.engUser, auditor.body.id)).status, 200)

  const me = (await server.call('GET', '/api/me', { as: engMember })).body
  assert.equal(me.role.name, 'Log reader')
  assert.deepEqual(me.permissions, ['audit.view'])

  const log = await server.call('GET', '/api/admin/audit', { as: engMember })
  assert.equal(log.status, 200)
  assert.ok(log.body.some(entry => entry.summary === 'Created role Log reader: See the audit log'))
  assert.ok(log.body.some(entry => entry.summary === 'Changed Eng Person’s role from Member to Log reader'))
  for (const path of ['/api/issues', '/api/projects', '/api/teams', '/api/labels', '/api/notifications', `/api/people/${fixtures.engUser.id}`, '/api/activity/momentum', '/api/users', '/api/roles']) {
    assert.equal((await server.call('GET', path, { as: engMember })).status, 403, path)
  }
})

test('a viewer can look at issues in their teams but change nothing', async () => {
  await giveRole(fixtures.engUser, 'role_viewer')
  for (const path of ['/api/users', '/api/roles', '/api/admin/audit', '/api/activity/momentum']) {
    assert.equal((await server.call('GET', path, { as: engMember })).status, 403, path)
  }
  const list = await server.call('GET', '/api/issues', { as: engMember })
  assert.equal(list.status, 200)
  assert.deepEqual(list.body.map(issue => issue.title), ['Eng work'], 'teams decide what they see')
  assert.equal((await server.call('GET', `/api/issues/${identifier(engIssue)}`, { as: engMember })).status, 200)

  const edit = await server.call('PATCH', `/api/issues/${identifier(engIssue)}`, { as: engMember, body: { status: 'DONE' } })
  assert.equal(edit.status, 403)
  assert.equal(edit.body.error, 'Your role doesn’t let you change issues.')
  const create = await server.call('POST', '/api/issues', { as: engMember, body: { teamKey: 'ENG', title: 'New' } })
  assert.equal(create.body.error, 'Your role doesn’t let you create issues.')
  const comment = await server.call('POST', `/api/issues/${identifier(engIssue)}/comments`, { as: engMember, body: { body: 'Hi' } })
  assert.equal(comment.body.error, 'Your role doesn’t let you write comments.')
  assert.equal((await server.call('DELETE', `/api/issues/${identifier(engIssue)}`, { as: engMember })).status, 403)
  assert.equal((await prisma.issue.findUnique({ where: { id: engIssue.id } })).status, 'TODO')
})

test('changing Member changes it for every member at once', async () => {
  const without = ['issue.view', 'issue.edit', 'issue.assign', 'issue.delete', 'comment.write', 'project.view', 'activity.view']
  const edited = await editRole('role_member', { permissions: without })
  assert.equal(edited.status, 200)
  const create = await server.call('POST', '/api/issues', { as: engMember, body: { teamKey: 'ENG', title: 'New' } })
  assert.equal(create.status, 403)
  assert.ok((await auditSummaries()).includes('Updated role Member: removed Create issues'))

  // New people still get Member.
  const created = await prisma.user.create({ data: { email: 'new@test.example', name: 'New Person' } })
  assert.equal(created.roleId, 'role_member')
})

test('built-in roles keep their place: Super admin and Admin never change, the others keep their names', async () => {
  assert.equal((await editRole('role_owner', { permissions: ['issue.view'] })).status, 400)
  assert.equal((await editRole('role_admin', { description: 'x' })).status, 400)
  assert.equal((await editRole('role_member', { name: 'Staff' })).status, 400)
  assert.equal((await server.call('DELETE', '/api/roles/role_viewer', { as: admin })).status, 400)
  assert.equal((await editRole('role_viewer', {})).status, 400, 'nothing to change')
})

test('a role someone still has can’t be deleted', async () => {
  const client = await createRole({ name: 'Client', permissions: ['issue.view'] })
  await giveRole(fixtures.engUser, client.body.id)
  const inUse = await server.call('DELETE', `/api/roles/${client.body.id}`, { as: admin })
  assert.equal(inUse.status, 409)
  await giveRole(fixtures.engUser, 'role_member')
  assert.equal((await server.call('DELETE', `/api/roles/${client.body.id}`, { as: admin })).status, 204)
  assert.ok((await auditSummaries()).includes('Deleted role Client'))
})

test('nobody can hand out more power than they have', async () => {
  const memberPermissions = (await server.call('GET', '/api/roles', { as: admin })).body.find(role => role.key === 'member').permissions
  const lead = await createRole({ name: 'People lead', permissions: [...memberPermissions, 'members.manage', 'roles.manage'] })
  await giveRole(fixtures.engUser, lead.body.id)

  const tooMuch = await createRole({ name: 'Snoop', permissions: ['audit.view'] }, engMember)
  assert.equal(tooMuch.status, 403)
  assert.equal(tooMuch.body.error, 'You can’t give a role permissions you don’t have yourself: See the audit log.')
  assert.equal((await editRole('role_viewer', { permissions: ['issue.view', 'audit.view'] }, engMember)).status, 403)
  assert.equal((await giveRole(fixtures.desUser, 'role_admin', engMember)).status, 403)
  assert.equal((await giveRole(fixtures.adminUser, 'role_viewer', engMember)).status, 403, 'nor manage someone stronger')

  assert.equal((await giveRole(fixtures.desUser, 'role_viewer', engMember)).status, 200)
  assert.equal((await createRole({ name: 'Readers', permissions: ['issue.view'] }, engMember)).status, 201)
  assert.equal((await server.call('GET', '/api/issues', { as: desMember })).status, 200)
})
