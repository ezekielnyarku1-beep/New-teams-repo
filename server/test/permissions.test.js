import test from 'node:test'
import assert from 'node:assert/strict'
import {
  allPermissions,
  can,
  canGrant,
  cleanPermissions,
  deniedMessage,
  enforcePermissions,
  issuePermissionFor,
  ownerOnlyPermissions,
  permissionsOfRole,
  systemRoles,
} from '../src/permissions.js'

const roleWith = permissions => ({ role: { key: null, permissions } })
const builtIn = key => ({ role: systemRoles.find(role => role.key === key) })
const passes = (user, path, method = 'GET', body) => {
  let continued = false
  enforcePermissions({ path, method, body, user }, {}, () => { continued = true })
  return continued
}

test('owners can do everything, admins everything but owner-only things, and edits to them are ignored', () => {
  assert.deepEqual(permissionsOfRole({ key: 'owner', permissions: [] }), allPermissions)
  const adminPermissions = permissionsOfRole({ key: 'admin', permissions: ['issue.view'] })
  assert.ok(adminPermissions.includes('members.manage'))
  for (const permission of ownerOnlyPermissions) assert.ok(!adminPermissions.includes(permission), permission)
})

test('only known permissions count, and each needs the one it depends on', () => {
  assert.deepEqual(cleanPermissions(['fly', 'audit.view']), ['audit.view'])
  assert.deepEqual(cleanPermissions(['issue.create', 'audit.export']), [], 'nothing to create or export without seeing')
  assert.deepEqual(cleanPermissions(['issue.create', 'issue.view']), ['issue.view', 'issue.create'])
  assert.deepEqual(cleanPermissions('issue.view'), [])
})

test('the built-in Member and Viewer roles', () => {
  assert.ok(can(builtIn('member'), 'issue.create'))
  assert.ok(!can(builtIn('member'), 'audit.view'))
  assert.deepEqual(permissionsOfRole(builtIn('viewer').role), ['issue.view', 'project.view'])
})

test('the built-in Lead and Auditor roles', () => {
  const lead = builtIn('lead')
  for (const key of ['project.manage', 'labels.manage', 'content.moderate', 'momentum.view']) assert.ok(can(lead, key), key)
  for (const key of ['members.manage', 'roles.manage', 'teams.manage', 'audit.view']) assert.ok(!can(lead, key), key)

  const auditor = builtIn('auditor')
  assert.deepEqual(permissionsOfRole(auditor.role), ['audit.view'], 'only the audit log')
  for (const path of ['/activity/momentum', '/people/x']) assert.throws(() => passes(auditor, path), { status: 403 }, path)
  assert.equal(passes(auditor, '/admin/audit'), true)
  assert.throws(() => passes(auditor, '/issues'), { status: 403 })
  assert.ok(!can(auditor, 'audit.export'))

  // Each role sees only its own part: a Viewer gets nothing a Member has beyond looking at issues and projects.
  const viewer = builtIn('viewer')
  for (const path of ['/people/x', '/activity/momentum', '/admin/audit']) {
    assert.throws(() => passes(viewer, path), { status: 403 }, path)
  }
  for (const [method, path] of [['POST', '/issues'], ['PATCH', '/issues/ENG-1'], ['POST', '/issues/ENG-1/comments'], ['DELETE', '/issues/ENG-1']]) {
    assert.throws(() => passes(viewer, path, method), { status: 403 }, `${method} ${path}`)
  }

  // Every built-in role's list is already clean, so what's stored is what applies.
  for (const role of systemRoles) assert.deepEqual(cleanPermissions(role.permissions), role.permissions, role.name)
})

test('nobody can grant a permission they lack', () => {
  assert.ok(canGrant(builtIn('admin'), ['members.manage', 'issue.view']))
  assert.ok(!canGrant(builtIn('admin'), ['audit.export']))
  assert.ok(canGrant(builtIn('owner'), allPermissions))
})

test('an auditor reaches only the audit log', () => {
  const auditor = roleWith(['audit.view'])
  assert.equal(passes(auditor, '/admin/audit'), true)
  assert.equal(passes(auditor, '/me'), true)
  for (const path of ['/issues', '/projects', '/teams', '/labels', '/notifications', '/people/x', '/activity/momentum']) {
    assert.throws(() => passes(auditor, path), { status: 403 }, path)
  }
})

test('seeing issues without changing them', () => {
  const viewer = roleWith(['issue.view'])
  assert.equal(passes(viewer, '/issues'), true)
  assert.equal(passes(viewer, '/issues/eng-1/attachments/a'), true, 'downloading a file is reading')
  for (const [path, method, permission] of [
    ['/issues', 'POST', 'issue.create'],
    ['/issues/eng-1', 'PATCH', 'issue.edit'],
    ['/issues/eng-1', 'DELETE', 'issue.delete'],
    ['/issues/eng-1/comments', 'POST', 'comment.write'],
    ['/issues/eng-1/links', 'POST', 'issue.edit'],
  ]) {
    assert.throws(() => passes(viewer, path, method, {}), { message: deniedMessage(permission) }, `${method} ${path}`)
  }
})

test('each issue change needs its own permission, and assigning needs issue.assign', () => {
  const editor = roleWith(['issue.view', 'issue.edit', 'comment.write'])
  assert.equal(passes(editor, '/issues/eng-1', 'PATCH', { title: 'x' }), true)
  assert.throws(() => passes(editor, '/issues/eng-1', 'PATCH', { assigneeId: 'id' }), { message: deniedMessage('issue.assign') })
  assert.equal(passes(editor, '/issues/eng-1/comments/c', 'DELETE'), true, 'their own comment: the route checks it is theirs')
  assert.equal(passes(roleWith(['issue.view', 'content.moderate']), '/issues/eng-1', 'DELETE'), true, 'moderators delete anyone’s')
})

test('each issue change maps to the permission that describes it', () => {
  assert.equal(issuePermissionFor('POST', '/issues'), 'issue.create')
  assert.equal(issuePermissionFor('POST', '/issues/'), 'issue.create')
  assert.equal(issuePermissionFor('DELETE', '/issues/eng-1'), 'issue.delete')
  assert.equal(issuePermissionFor('DELETE', '/issues/eng-1/comments/c'), 'comment.write')
  assert.equal(issuePermissionFor('PATCH', '/issues/eng-1/comments/c'), 'comment.write')
  assert.equal(issuePermissionFor('POST', '/issues/eng-1/attachments'), 'issue.edit')
})
