import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/db.js'
import { addIssue, admin, engMember, createFixtures, resetDatabase, startServer } from './helpers.js'
let server
before(async () => {
 await resetDatabase()
 const fixtures = await createFixtures()
 // The first test opens an issue as a member with history turned off, so there has to be one.
 await addIssue(fixtures.eng, fixtures.engUser, { title: 'Existing work', status: 'TODO' })
 server = await startServer()
})
after(async () => { await server?.close(); await prisma.$disconnect() })
test('only admins can change permissions; restrictions apply immediately and history is omitted', async () => {
 const user = await prisma.user.findUnique({ where: { email: engMember } })
 const path = '/api/users/' + user.id + '/permissions'
 assert.equal((await server.call('PATCH', path, { as: engMember, body: { inbox: false } })).status, 403)
 assert.equal((await server.call('PATCH', path, { as: admin, body: { inbox: 'no' } })).status, 400)
 assert.equal((await server.call('PATCH', path, { as: admin, body: { inbox: false, activity: false, create: false } })).status, 200)
 assert.equal((await server.call('GET', '/api/notifications', { as: engMember })).status, 403)
 assert.equal((await server.call('GET', '/api/people/' + user.id, { as: engMember })).status, 403)
 assert.equal((await server.call('POST', '/api/issues', { as: engMember, body: {} })).status, 403)
 const issues = await server.call('GET', '/api/issues', { as: engMember })
 assert.equal(issues.status, 200)
 const detail = await server.call('GET', '/api/issues/' + issues.body[0].identifier, { as: engMember })
 assert.equal(detail.status, 200)
 assert.deepEqual(detail.body.activity, [])
 assert.equal(detail.body.activityHidden, true)
 const adminDetail = await server.call('GET', '/api/issues/' + issues.body[0].identifier, { as: admin })
 assert.equal(adminDetail.body.activityHidden, false)
 assert.equal((await server.call('GET', '/api/notifications', { as: admin })).status, 200)
 assert.equal((await server.call('PATCH', path, { as: admin, body: { inbox: true } })).status, 200)
 assert.equal((await server.call('GET', '/api/notifications', { as: engMember })).status, 200)
})

test('permission changes are logged in plain words, and admins cannot be limited', async () => {
 const user = await prisma.user.findUnique({ where: { email: engMember } })
 const path = '/api/users/' + user.id + '/permissions'
 await prisma.user.update({ where: { id: user.id }, data: { permissions: { activity: false, create: false } } })
 await server.call('PATCH', path, { as: admin, body: { inbox: true, activity: true, create: true, assign: false } })
 const [entry] = (await server.call('GET', '/api/admin/audit', { as: admin })).body
 assert.equal(entry.summary, 'Permissions for Eng Person: turned on Activity, Create; turned off Assign')
 const before = (await server.call('GET', '/api/admin/audit', { as: admin })).body.length
 assert.equal((await server.call('PATCH', path, { as: admin, body: { assign: false } })).status, 200)
 assert.equal((await server.call('GET', '/api/admin/audit', { as: admin })).body.length, before, 'saving without a change adds no entry')
 const adminUser = await prisma.user.findUnique({ where: { email: admin } })
 assert.equal((await server.call('PATCH', '/api/users/' + adminUser.id + '/permissions', { as: admin, body: { inbox: false } })).status, 400)
})
