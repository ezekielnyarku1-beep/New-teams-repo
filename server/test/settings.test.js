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

test('everyone signed in can read the workspace name, with a default', async () => {
  const response = await server.call('GET', '/api/workspace', { as: engMember })
  assert.equal(response.status, 200)
  assert.equal(response.body.name, 'My workspace')
})

const owner = 'owner@test.example'
const addOwner = (email = owner, name = 'Owner Person') => prisma.user.create({ data: { email, name, roleId: 'role_owner' } })
const setRole = (user, roleId, as) => server.call('PATCH', `/api/users/${user.id}`, { as, body: { roleId } })

test('only owners can rename the workspace', async () => {
  await addOwner()
  const denied = await server.call('PATCH', '/api/workspace', { as: engMember, body: { name: 'Acme' } })
  assert.equal(denied.status, 403)
  const notOwner = await server.call('PATCH', '/api/workspace', { as: admin, body: { name: 'Acme' } })
  assert.equal(notOwner.status, 403)
  assert.equal(notOwner.body.error, 'Your role doesn’t let you change the workspace.')
  const empty = await server.call('PATCH', '/api/workspace', { as: owner, body: { name: '  ' } })
  assert.equal(empty.status, 400)
  const renamed = await server.call('PATCH', '/api/workspace', { as: owner, body: { name: 'Sample workspace' } })
  assert.equal(renamed.body.name, 'Sample workspace')
  const read = await server.call('GET', '/api/workspace', { as: desMember })
  assert.equal(read.body.name, 'Sample workspace')
})

test('only people who manage people see the user list, with each person’s teams and role', async () => {
  const denied = await server.call('GET', '/api/users', { as: engMember })
  assert.equal(denied.status, 403)
  const response = await server.call('GET', '/api/users', { as: admin })
  assert.equal(response.status, 200)
  const eng = response.body.find(user => user.email === engMember)
  assert.deepEqual(eng.teams.map(team => team.key), ['ENG'])
  assert.equal(eng.role.name, 'Member')
})

test('nobody can give a role with more power than their own', async () => {
  await addOwner()
  assert.equal((await setRole(fixtures.engUser, 'role_admin', engMember)).status, 403)
  const ownerByAdmin = await setRole(fixtures.engUser, 'role_owner', admin)
  assert.equal(ownerByAdmin.status, 403)
  assert.equal(ownerByAdmin.body.error, 'You can’t give the role Owner: it can do things yours can’t.')
  const promoted = await setRole(fixtures.engUser, 'role_admin', admin)
  assert.equal(promoted.status, 200)
  assert.equal(promoted.body.role.key, 'admin')
  assert.equal((await setRole(fixtures.engUser, 'role_viewer', admin)).body.role.key, 'viewer')
  assert.equal((await setRole(fixtures.desUser, 'role_owner', owner)).body.role.key, 'owner')
  assert.equal((await setRole(fixtures.engUser, 'no-such-role', owner)).status, 404)
  assert.equal((await server.call('PATCH', `/api/users/${fixtures.engUser.id}`, { as: owner, body: {} })).status, 400)
  assert.equal((await setRole({ id: 'not-an-id' }, 'role_admin', owner)).status, 404)
})

test('admins cannot change or deactivate an owner', async () => {
  const top = await addOwner()
  assert.equal((await setRole(top, 'role_member', admin)).status, 403)
  const deactivate = await server.call('POST', `/api/users/${top.id}/deactivate`, { as: admin })
  assert.equal(deactivate.status, 403)
  assert.equal(deactivate.body.error, 'You can’t deactivate Owner Person: their role can do things yours can’t.')
  assert.equal((await prisma.user.findUnique({ where: { id: top.id } })).deactivatedAt, null)
})

test('admins still manage members: they can deactivate and reactivate them', async () => {
  assert.equal((await setRole(fixtures.engUser, 'role_member', admin)).status, 200)
  const off = await server.call('POST', `/api/users/${fixtures.engUser.id}/deactivate`, { as: admin })
  assert.equal(off.status, 200)
  const on = await server.call('POST', `/api/users/${fixtures.engUser.id}/reactivate`, { as: admin })
  assert.equal(on.status, 200)
})

test('an owner manages admins, but cannot change their own role', async () => {
  const top = await addOwner()
  assert.equal((await setRole(top, 'role_member', owner)).status, 400)
  assert.equal((await setRole(fixtures.adminUser, 'role_member', owner)).status, 200)
  const second = await addOwner('owner2@test.example', 'Second Owner')
  const off = await server.call('POST', `/api/users/${second.id}/deactivate`, { as: owner })
  assert.equal(off.status, 200)
  const on = await server.call('POST', `/api/users/${second.id}/reactivate`, { as: owner })
  assert.equal(on.status, 200)
})

test('admins add and remove team members, and access follows', async () => {
  const before = await server.call('GET', '/api/teams/DES', { as: engMember })
  assert.equal(before.status, 404)

  const denied = await server.call('POST', '/api/teams/DES/members', { as: engMember, body: { userId: fixtures.engUser.id } })
  assert.equal(denied.status, 403)
  const added = await server.call('POST', '/api/teams/DES/members', { as: admin, body: { userId: fixtures.engUser.id } })
  assert.equal(added.status, 201)
  assert.deepEqual(added.body.map(member => member.name), ['Des Person', 'Eng Person'])
  const again = await server.call('POST', '/api/teams/DES/members', { as: admin, body: { userId: fixtures.engUser.id } })
  assert.equal(again.status, 409)
  const nowVisible = await server.call('GET', '/api/teams/DES', { as: engMember })
  assert.equal(nowVisible.status, 200)

  const removed = await server.call('DELETE', `/api/teams/DES/members/${fixtures.engUser.id}`, { as: admin })
  assert.equal(removed.status, 200)
  assert.deepEqual(removed.body.map(member => member.name), ['Des Person'])
  const hiddenAgain = await server.call('GET', '/api/teams/DES', { as: engMember })
  assert.equal(hiddenAgain.status, 404)
  const notMember = await server.call('DELETE', `/api/teams/DES/members/${fixtures.engUser.id}`, { as: admin })
  assert.equal(notMember.status, 404)
})

test('adding a member checks the user', async () => {
  const badId = await server.call('POST', '/api/teams/ENG/members', { as: admin, body: { userId: 'nope' } })
  assert.equal(badId.status, 400)
  const unknown = await server.call('POST', '/api/teams/ENG/members', {
    as: admin,
    body: { userId: '00000000-0000-4000-8000-000000000000' },
  })
  assert.equal(unknown.status, 404)
})
