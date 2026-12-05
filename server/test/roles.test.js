import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/db.js'
import { addIssue, admin, createFixtures, engMember, resetDatabase, startServer } from './helpers.js'

let server
let fixtures
let otherProject
let inScope
let outOfScope

before(async () => {
  await resetDatabase()
  fixtures = await createFixtures()
  otherProject = await prisma.project.create({ data: { name: 'Secret project', teamId: fixtures.eng.id } })
  inScope = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Visible work', status: 'TODO', projectId: fixtures.engProject.id })
  outOfScope = await addIssue(fixtures.eng, fixtures.engUser, { title: 'Hidden work', status: 'TODO', projectId: otherProject.id })
  await addIssue(fixtures.eng, fixtures.engUser, { title: 'Hidden sub-issue', status: 'DONE', projectId: otherProject.id, parentId: inScope.id })
  server = await startServer()
})
after(async () => { await server?.close(); await prisma.$disconnect() })

const identifier = issue => `ENG-${issue.number}`
const titles = response => response.body.map(issue => issue.title).sort()
const nothing = { overview: 'none', issues: 'none', projects: 'none', people: 'none', momentum: 'none', audit: 'none' }

async function giveRole(roleId) {
  return server.call('PATCH', `/api/users/${fixtures.engUser.id}/access-role`, { as: admin, body: { accessRoleId: roleId } })
}
const createRole = body => server.call('POST', '/api/roles', { as: admin, body })

test('only admins manage roles, and roles must make sense', async () => {
  assert.equal((await server.call('GET', '/api/roles', { as: engMember })).status, 403)
  assert.equal((await server.call('POST', '/api/roles', { as: engMember, body: { name: 'Sneaky' } })).status, 403)
  assert.equal((await createRole({ name: '' })).status, 400)
  assert.equal((await createRole({ name: 'Odd', access: { fly: true } })).status, 400)
  assert.equal((await createRole({ name: 'Odd', access: { audit: 'edit' } })).status, 400, 'the audit log can only be viewed')
  assert.equal((await createRole({ name: 'Nothing', access: nothing })).status, 400, 'a role must open at least one page')
  assert.equal((await createRole({ name: 'Empty', allProjects: false, projectIds: [] })).status, 400)

  const created = await createRole({ name: 'Team lead', description: 'Runs a team' })
  assert.equal(created.status, 201)
  assert.equal(created.body.access.issues, 'edit', 'anything left out starts as normal member access')
  assert.equal(created.body.access.audit, 'none')
  assert.equal((await createRole({ name: 'team LEAD' })).status, 409)
})

test('an auditor sees only the audit log, and lands there', async () => {
  const auditor = await createRole({ name: 'Auditor', access: { ...nothing, audit: 'view' } })
  assert.equal(auditor.status, 201)
  assert.equal((await giveRole(auditor.body.id)).status, 200)

  const me = (await server.call('GET', '/api/me', { as: engMember })).body
  assert.equal(me.accessRole.name, 'Auditor')
  assert.deepEqual(me.access, { ...nothing, audit: 'view', create: true, edit: true, assign: true, delete: true })

  const log = await server.call('GET', '/api/admin/audit', { as: engMember })
  assert.equal(log.status, 200)
  assert.ok(log.body.some(entry => entry.summary === 'Created access level Auditor'))
  for (const path of ['/api/issues', '/api/projects', '/api/teams', '/api/labels', `/api/people/${fixtures.engUser.id}`, '/api/activity/momentum']) {
    assert.equal((await server.call('GET', path, { as: engMember })).status, 403, path)
  }
  assert.equal((await server.call('GET', '/api/admin/archived', { as: engMember })).status, 403, 'other admin pages stay closed')
  assert.equal((await server.call('GET', '/api/users', { as: engMember })).status, 403)
})

test('view-only issues: everything can be read, nothing can be changed', async () => {
  const viewer = await createRole({ name: 'Viewer', access: { ...nothing, overview: 'view', issues: 'view', projects: 'view' } })
  await giveRole(viewer.body.id)

  assert.equal((await server.call('GET', '/api/issues?team=ENG', { as: engMember })).status, 200)
  const detail = await server.call('GET', `/api/issues/${identifier(inScope)}`, { as: engMember })
  assert.equal(detail.status, 200)
  assert.equal(detail.body.activityHidden, true, 'history is part of People and activity, which this role leaves out')

  const refused = [
    ['POST', '/api/issues', { teamKey: 'ENG', title: 'New', status: 'TODO' }],
    ['PATCH', `/api/issues/${identifier(inScope)}`, { status: 'DONE' }],
    ['DELETE', `/api/issues/${identifier(inScope)}`],
    ['POST', `/api/issues/${identifier(inScope)}/comments`, { body: 'Hello' }],
  ]
  for (const [method, path, body] of refused) {
    const response = await server.call(method, path, { as: engMember, body })
    assert.equal(response.status, 403, `${method} ${path}`)
    assert.equal(response.body.error, 'Your access level lets you view issues, not change them.')
  }

  // Letting the role edit changes it for everyone who has it, straight away, and is logged in plain words.
  await server.call('PATCH', `/api/roles/${viewer.body.id}`, { as: admin, body: { access: { issues: 'edit', create: false, delete: false } } })
  assert.equal((await server.call('PATCH', `/api/issues/${identifier(inScope)}`, { as: engMember, body: { title: 'Visible work' } })).status, 200)
  assert.equal((await server.call('POST', '/api/issues', { as: engMember, body: { teamKey: 'ENG', title: 'New', status: 'TODO' } })).status, 403)
  const [entry] = (await server.call('GET', '/api/admin/audit', { as: admin })).body
  assert.equal(entry.summary, 'Updated access level Viewer: Issues: can edit; turned off Create, Delete')
})

test('a role limited to certain projects hides everything else, including progress and sub-issues', async () => {
  const client = await createRole({ name: 'Client', allProjects: false, projectIds: [fixtures.engProject.id] })
  assert.equal(client.status, 201)
  assert.deepEqual(client.body.projects.map(project => project.name), ['Eng project'])
  await giveRole(client.body.id)

  assert.equal((await server.call('GET', '/api/me', { as: engMember })).body.limitedToProjects, true)
  assert.deepEqual(titles(await server.call('GET', '/api/issues', { as: engMember })), ['Visible work'])
  assert.deepEqual(titles(await server.call('GET', `/api/issues?project=${otherProject.id}`, { as: engMember })), [],
    'asking for a hidden project directly shows nothing')
  assert.deepEqual(titles(await server.call('GET', '/api/issues?search=work', { as: engMember })), ['Visible work'])
  assert.equal((await server.call('GET', `/api/issues/${identifier(outOfScope)}`, { as: engMember })).status, 404)
  assert.equal((await server.call('PATCH', `/api/issues/${identifier(outOfScope)}`, { as: engMember, body: { title: 'x' } })).status, 404)

  const detail = await server.call('GET', `/api/issues/${identifier(inScope)}`, { as: engMember })
  assert.deepEqual(detail.body.children, [], 'a sub-issue in a hidden project is left out')
  assert.equal(detail.body.subIssues, null)

  assert.deepEqual((await server.call('GET', '/api/projects', { as: engMember })).body.map(project => project.name), ['Eng project'])
  assert.equal((await server.call('GET', `/api/projects/${otherProject.id}`, { as: engMember })).status, 404)
  const [team] = (await server.call('GET', '/api/teams', { as: engMember })).body
  assert.equal(team.progress.issueCount, 1, 'team progress only counts issues they can see')

  // New issues have to go in a project they can see, so they never create something that vanishes.
  const create = body => server.call('POST', '/api/issues', { as: engMember, body: { teamKey: 'ENG', title: 'New', status: 'TODO', ...body } })
  assert.equal((await create({})).status, 400)
  assert.equal((await create({ projectId: otherProject.id })).status, 400)
  assert.equal((await create({ projectId: fixtures.engProject.id })).status, 201)
  assert.equal((await create({ projectId: fixtures.engProject.id, parentId: outOfScope.id })).status, 400)
  assert.equal((await server.call('PATCH', `/api/issues/${identifier(inScope)}`, { as: engMember, body: { projectId: null } })).status, 400)

  assert.equal((await server.call('GET', `/api/issues/${identifier(outOfScope)}`, { as: admin })).status, 200, 'admins are never limited')
})

test('roles cannot be deleted while someone has them, and admins never keep one', async () => {
  const role = (await server.call('GET', '/api/roles', { as: admin })).body.find(each => each.name === 'Client')
  assert.equal(role.memberCount, 1)
  assert.equal((await server.call('DELETE', `/api/roles/${role.id}`, { as: admin })).status, 409)

  assert.equal((await giveRole(null)).status, 200)
  assert.ok(titles(await server.call('GET', '/api/issues?team=ENG', { as: engMember })).includes('Hidden work'),
    'without a role they have normal member access again')
  assert.equal((await server.call('GET', '/api/me', { as: engMember })).body.access.issues, 'edit')
  const [entry] = (await server.call('GET', '/api/admin/audit', { as: admin })).body
  assert.equal(entry.summary, 'Took the access level Client away from Eng Person')
  assert.equal((await server.call('DELETE', `/api/roles/${role.id}`, { as: admin })).status, 204)

  const lead = (await server.call('GET', '/api/roles', { as: admin })).body.find(each => each.name === 'Team lead')
  const onAdmin = await server.call('PATCH', `/api/users/${fixtures.adminUser.id}/access-role`, { as: admin, body: { accessRoleId: lead.id } })
  assert.equal(onAdmin.status, 400)
})
