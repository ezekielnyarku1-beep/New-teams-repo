import test from 'node:test'
import assert from 'node:assert/strict'
import { accessOf, allowed, enforcePermissions, issuePermissionFor, normalizeAccess, permissionMessages } from '../src/permissions.js'

const member = { role: 'MEMBER' }
const withRole = permissions => ({ role: 'MEMBER', accessRole: { permissions, projects: [], allProjects: true } })
const passes = (user, path, method = 'GET', body) => {
  let continued = false
  enforcePermissions({ path, method, body, user }, {}, () => { continued = true })
  return continued
}

test('members without a role keep normal member access; admins can do everything', () => {
  assert.equal(accessOf(member).issues, 'edit')
  assert.equal(accessOf(member).audit, 'none')
  assert.equal(allowed(member, 'delete'), true)
  for (const role of ['ADMIN', 'SUPER_ADMIN']) {
    const admin = { role, accessRole: { permissions: { issues: 'none' } } }
    assert.equal(accessOf(admin).audit, 'view', 'a role never limits an admin')
    assert.equal(allowed(admin, 'create'), true)
  }
})

test('an auditor role reaches only the audit log', () => {
  const auditor = withRole({ overview: 'none', issues: 'none', projects: 'none', people: 'none', momentum: 'none', audit: 'view' })
  assert.equal(passes(auditor, '/admin/audit'), true)
  assert.equal(passes(auditor, '/me'), true)
  for (const path of ['/issues', '/projects', '/teams', '/labels', '/notifications', '/people/x', '/activity/momentum']) {
    assert.throws(() => passes(auditor, path), { status: 403 }, path)
  }
})

test('view-only issues can be read but nothing about them can change', () => {
  const viewer = withRole({ overview: 'view', issues: 'view', projects: 'view', people: 'none', momentum: 'none', audit: 'none' })
  assert.equal(passes(viewer, '/issues'), true)
  assert.equal(passes(viewer, '/issues/eng-1'), true)
  assert.equal(passes(viewer, '/issues/eng-1/attachments/a'), true, 'downloading a file is reading')
  for (const [path, method] of [['/issues', 'POST'], ['/issues/eng-1', 'PATCH'], ['/issues/eng-1', 'DELETE'], ['/issues/eng-1/comments', 'POST'], ['/issues/eng-1/links', 'POST']]) {
    assert.throws(() => passes(viewer, path, method, {}), { message: permissionMessages.view }, `${method} ${path}`)
  }
})

test('with issues editable, each action still needs its own switch', () => {
  const lead = withRole({ issues: 'edit', overview: 'view', projects: 'view', people: 'view', momentum: 'none', audit: 'none', create: true, edit: true, assign: false, delete: false })
  assert.equal(passes(lead, '/issues', 'POST', {}), true)
  assert.equal(passes(lead, '/issues/eng-1', 'PATCH', { title: 'x' }), true)
  assert.throws(() => passes(lead, '/issues/eng-1', 'PATCH', { assigneeId: 'id' }), { message: permissionMessages.assign })
  assert.throws(() => passes(lead, '/issues/eng-1', 'DELETE'), { message: permissionMessages.delete })
  // Deleting your own comment counts as editing, not as deleting an issue.
  assert.equal(passes(lead, '/issues/eng-1/comments/c', 'DELETE'), true)
})

test('each issue change maps to the switch that describes it', () => {
  assert.equal(issuePermissionFor('POST', '/issues'), 'create')
  assert.equal(issuePermissionFor('POST', '/issues/'), 'create')
  assert.equal(issuePermissionFor('DELETE', '/issues/eng-1'), 'delete')
  assert.equal(issuePermissionFor('DELETE', '/issues/eng-1/comments/c'), 'edit')
  assert.equal(issuePermissionFor('POST', '/issues/eng-1/comments'), 'edit')
})

test('roles saved before pages existed are read sensibly, and bad values never grant access', () => {
  const oldViewer = normalizeAccess({ activity: true, create: false, edit: false, assign: false, delete: false })
  assert.equal(oldViewer.issues, 'view')
  assert.equal(oldViewer.people, 'view')
  assert.equal(normalizeAccess({ activity: false }).people, 'none')
  assert.equal(normalizeAccess({ issues: 'edit' }).create, true)
  assert.equal(normalizeAccess({ issues: 'owner', audit: 'edit' }).issues, 'none')
  assert.equal(normalizeAccess({ issues: 'owner', audit: 'edit' }).audit, 'none')
})
