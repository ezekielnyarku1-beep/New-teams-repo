import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/db.js'
import { admin, engMember, createFixtures, resetDatabase, startServer } from './helpers.js'
let server
before(async () => { await resetDatabase(); await createFixtures(); server = await startServer() })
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
 assert.equal((await server.call('GET', '/api/notifications', { as: admin })).status, 200)
 assert.equal((await server.call('PATCH', path, { as: admin, body: { inbox: true } })).status, 200)
 assert.equal((await server.call('GET', '/api/notifications', { as: engMember })).status, 200)
})
