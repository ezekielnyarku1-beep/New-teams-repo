// Access, mirrored from server/src/permissions.js so the app hides what the server would refuse.
// The server sends each person's access with /api/me: a level for each page (none, view or edit) and the issue
// actions they may take. Admins can do everything; a custom role decides for its members.
export const roleNames = { SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', MEMBER: 'Member' }

export const isAdminRole = role => ['ADMIN', 'SUPER_ADMIN'].includes(role)

const pageOfKey = { activity: 'people' }

// Can they open this page? `work` means any of Overview, Issues or Projects, which all show issues.
export function canOpen(me, page) {
  const access = me?.access
  if (!access) return false
  if (page === 'work') return ['overview', 'issues', 'projects'].some(key => access[key] !== 'none')
  return access[page] !== undefined && access[page] !== 'none'
}

// Can they do this? create, edit, assign and delete need Issues set to edit; activity is the People and activity page.
export function canUse(me, key) {
  if (!me?.access) return false
  if (pageOfKey[key]) return canOpen(me, pageOfKey[key])
  return me.access.issues === 'edit' && me.access[key] === true
}

// Where someone lands after signing in: the first page their role lets them open.
export function homePath(me) {
  if (!me?.access) return '/overview'
  if (canOpen(me, 'overview')) return '/overview'
  if (canOpen(me, 'issues')) return '/my-issues'
  if (canOpen(me, 'projects')) return '/projects'
  if (canOpen(me, 'people')) return `/people/${me.id}`
  if (canOpen(me, 'momentum')) return '/momentum'
  if (canOpen(me, 'audit')) return '/settings/audit'
  return '/settings/personal'
}

// Shown where something is locked, in the same words the server uses.
export const permissionOffMessages = {
  activity: 'Your access level doesn’t include people and activity.',
  view: 'Your access level lets you view issues, not change them.',
  create: 'Your access level doesn’t let you create issues.',
  edit: 'Your access level doesn’t let you change issues or comments.',
  assign: 'Your access level doesn’t let you assign issues.',
  delete: 'Your access level doesn’t let you delete issues.',
}

export const pageOffMessages = {
  work: 'Your access level doesn’t include issues or projects.',
  overview: 'Your access level doesn’t include the overview.',
  issues: 'Your access level doesn’t include issues.',
  projects: 'Your access level doesn’t include projects.',
  people: 'Your access level doesn’t include people and activity.',
  momentum: 'Your access level doesn’t include team momentum.',
  audit: 'Your access level doesn’t include the audit log.',
}

// Why an issue can't be changed: view-only access, or one action switched off.
export const lockedReason = (me, key) => (me?.access?.issues === 'edit' ? permissionOffMessages[key] : permissionOffMessages.view)
