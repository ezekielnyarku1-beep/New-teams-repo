import test from 'node:test'
import assert from 'node:assert/strict'
import { auditInApp, homePath } from '../src/lib/permissions.js'

const person = permissions => ({ id: 'u1', permissions })

test('auditors read the audit log in the app; admins keep it in Settings', () => {
  const auditor = person(['audit.view'])
  assert.equal(auditInApp(auditor), true)
  assert.equal(homePath(person(['audit.view'])), '/audit')

  const admin = person(['issue.view', 'audit.view', 'members.manage', 'roles.manage', 'teams.manage'])
  assert.equal(auditInApp(admin), false)
  assert.equal(homePath(person(['audit.view', 'teams.manage'])), '/settings/audit')

  assert.equal(auditInApp(person(['issue.view'])), false, 'no audit log, nothing to show')
})
