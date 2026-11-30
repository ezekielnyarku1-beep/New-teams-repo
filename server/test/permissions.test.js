import test from 'node:test'
import assert from 'node:assert/strict'
import { allowed, enforcePermissions } from '../src/permissions.js'
test('permissions default to existing member access; admins retain access', () => {
 assert.equal(allowed({ role: 'MEMBER' }, 'inbox'), true)
 assert.equal(allowed({ role: 'MEMBER', permissions: { inbox: false } }, 'inbox'), false)
 assert.equal(allowed({ role: 'ADMIN', permissions: { inbox: false } }, 'inbox'), true)
})
test('denied actions are blocked at the API, including trailing slash creates', () => {
 for (const [path, method, key, body] of [['/notifications','GET','inbox'],['/people/id','GET','activity'],['/issues/','POST','create'],['/issues/id','PATCH','edit'],['/issues/id','DELETE','delete'],['/issues/id','PATCH','assign',{assigneeId:'id'}]]) {
  assert.throws(() => enforcePermissions({path,method,body,user:{role:'MEMBER',permissions:{[key]:false}}},{},()=>assert.fail('must not continue')), /Permission disabled/)
 }
})

test('super admins retain every administrative permission', () => {
 for (const key of ['activity', 'inbox', 'create', 'edit', 'assign', 'delete']) {
  assert.equal(allowed({ role: 'SUPER_ADMIN', permissions: { [key]: false } }, key), true)
 }
})
