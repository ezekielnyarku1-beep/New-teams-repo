import { HttpError } from './errors.js'

export const permissionKeys = ['activity', 'inbox', 'create', 'edit', 'assign', 'delete']
export const allowed = (user, key) => ['ADMIN', 'SUPER_ADMIN'].includes(user.role) || user.permissions?.[key] !== false

// What a member sees when an admin has turned a permission off for them.
export const permissionMessages = {
  activity: 'An admin has turned off activity for you.',
  inbox: 'An admin has turned off your inbox.',
  create: 'An admin has turned off creating issues for you.',
  edit: 'An admin has turned off editing issues and comments for you.',
  assign: 'An admin has turned off assigning issues for you.',
  delete: 'An admin has turned off deleting issues for you.',
}

// Which switch covers a change to issues:
// - create: making a new issue (sub-issues included)
// - delete: deleting a whole issue
// - edit: every other change, including comments and blocker links
// - assign: also needed whenever the change sets an assignee
export function issuePermissionFor(method, path) {
  if (method === 'POST' && /^\/issues\/?$/.test(path)) return 'create'
  if (method === 'DELETE' && /^\/issues\/[^/]+\/?$/.test(path)) return 'delete'
  return 'edit'
}

export function enforcePermissions(req, res, next) {
  const path = req.path.toLowerCase()
  const check = key => { if (!allowed(req.user, key)) throw new HttpError(403, permissionMessages[key]) }
  if (path.startsWith('/notifications')) check('inbox')
  if (path.startsWith('/people')) check('activity')
  if (path.startsWith('/issues') && req.method !== 'GET') {
    check(issuePermissionFor(req.method, path))
    if (Object.hasOwn(req.body ?? {}, 'assigneeId')) check('assign')
  }
  next()
}
