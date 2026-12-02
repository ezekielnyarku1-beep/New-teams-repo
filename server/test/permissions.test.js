import test from 'node:test'
import assert from 'node:assert/strict'
import { allowed, enforcePermissions, issuePermissionFor, permissionMessages } from '../src/permissions.js'
test('permissions default to existing member access; admins retain access', () => {
 assert.equal(allowed({ role: 'MEMBER' }, 'inbox'), true)
 assert.equal(allowed({ role: 'MEMBER', permissions: { inbox: false } }, 'inbox'), false)
 assert.equal(allowed({ role: 'ADMIN', permissions: { inbox: false } }, 'inbox'), true)
})
test('denied actions are blocked at the API with a plain message, including trailing slash creates', () => {
 for (const [path, method, key, body] of [['/notifications','GET','inbox'],['/people/id','GET','activity'],['/issues/','POST','create'],['/issues/id','PATCH','edit'],['/issues/id','DELETE','delete'],['/issues/id','PATCH','assign',{assigneeId:'id'}],['/issues/id/comments','POST','edit'],['/issues/id/comments/c','DELETE','edit'],['/issues/id/blocked-by/b','DELETE','edit']]) {
  assert.throws(() => enforcePermissions({path,method,body,user:{role:'MEMBER',permissions:{[key]:false}}},{},()=>assert.fail('must not continue')), { message: permissionMessages[key] })
 }
})

test('each issue change maps to the switch that describes it', () => {
 assert.equal(issuePermissionFor('POST', '/issues'), 'create')
 assert.equal(issuePermissionFor('DELETE', '/issues/eng-1'), 'delete')
 assert.equal(issuePermissionFor('DELETE', '/issues/eng-1/comments/c'), 'edit')
 assert.equal(issuePermissionFor('DELETE', '/issues/eng-1/blocked-by/eng-2'), 'edit')
 assert.equal(issuePermissionFor('POST', '/issues/eng-1/comments'), 'edit')
 // Deleting your own comment or unlinking a blocker is not blocked by the Delete switch.
 assert.doesNotThrow(() => enforcePermissions({ path: '/issues/eng-1/comments/c', method: 'DELETE', user: { role: 'MEMBER', permissions: { delete: false } } }, {}, () => {}))
})

test('super admins retain every administrative permission', () => {
 for (const key of ['activity', 'inbox', 'create', 'edit', 'assign', 'delete']) {
  assert.equal(allowed({ role: 'SUPER_ADMIN', permissions: { [key]: false } }, key), true)
 }
})
