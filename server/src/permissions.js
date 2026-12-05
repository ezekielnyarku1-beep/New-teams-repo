import { HttpError } from './errors.js'

// Access is decided page by page. Each page has the levels it allows:
// - none: the page is hidden and the server refuses its data
// - view: they can look but change nothing
// - edit: they can change things (only Issues has this; Settings stay with admins)
export const pageLevels = {
  overview: ['none', 'view'],
  issues: ['none', 'view', 'edit'],
  projects: ['none', 'view'],
  people: ['none', 'view'],
  momentum: ['none', 'view'],
  audit: ['none', 'view'],
}
export const pageKeys = Object.keys(pageLevels)
// What someone who can edit issues may do there. All four only count when Issues is set to edit.
export const actionKeys = ['create', 'edit', 'assign', 'delete']

// A member without a custom role: what members always had. Momentum and the audit log stay with admins.
export const memberAccess = {
  overview: 'view', issues: 'edit', projects: 'view', people: 'view', momentum: 'none', audit: 'none',
  create: true, edit: true, assign: true, delete: true,
}
const fullAccess = { ...Object.fromEntries(pageKeys.map(key => [key, pageLevels[key].at(-1)])), ...Object.fromEntries(actionKeys.map(key => [key, true])) }

const isAdminRole = role => ['ADMIN', 'SUPER_ADMIN'].includes(role)

// A role's stored access, with anything missing or unknown filled in. Roles saved before pages existed held only on/off
// switches (activity, create, edit...), so those are read as: Issues editable if any action was on, else view only.
export function normalizeAccess(stored = {}) {
  const raw = stored ?? {}
  const legacy = !('issues' in raw)
  const legacyIssues = actionKeys.some(key => raw[key] !== false) ? 'edit' : 'view'
  const legacyPeople = raw.activity === false ? 'none' : 'view'
  const pages = Object.fromEntries(pageKeys.map(key => {
    const value = legacy ? { ...memberAccess, issues: legacyIssues, people: legacyPeople }[key] : raw[key]
    return [key, pageLevels[key].includes(value) ? value : 'none']
  }))
  const actions = Object.fromEntries(actionKeys.map(key => [key, raw[key] !== false]))
  return { ...pages, ...actions }
}

// What this person can open and do. Admins can do everything; a custom role decides for its members.
export function accessOf(user) {
  if (isAdminRole(user.role)) return fullAccess
  return user.accessRole ? normalizeAccess(user.accessRole.permissions) : memberAccess
}

export const canOpen = (user, page) => accessOf(user)[page] !== 'none'
// Issues, projects and the overview all show work (teams, issues, projects), so any of them lets someone read it.
export const seesWork = user => ['overview', 'issues', 'projects'].some(page => canOpen(user, page))
// May this person do this to issues? Only with Issues set to edit, and the action switched on.
export const allowed = (user, action) => {
  const access = accessOf(user)
  return access.issues === 'edit' && access[action] === true
}

// What someone is told when their role does not allow something.
export const permissionMessages = {
  work: 'Your access level doesn’t include issues or projects.',
  people: 'Your access level doesn’t include people and activity.',
  momentum: 'Your access level doesn’t include team momentum.',
  audit: 'Your access level doesn’t include the audit log.',
  view: 'Your access level lets you view issues, not change them.',
  create: 'Your access level doesn’t let you create issues.',
  edit: 'Your access level doesn’t let you edit issues or comments.',
  assign: 'Your access level doesn’t let you assign issues.',
  delete: 'Your access level doesn’t let you delete issues.',
}

// Which switch covers a change to issues:
// - create: making a new issue (sub-issues included)
// - delete: deleting a whole issue
// - edit: every other change, including comments, links and files
// - assign: also needed whenever the change sets an assignee
export function issuePermissionFor(method, path) {
  if (method === 'POST' && /^\/issues\/?$/.test(path)) return 'create'
  if (method === 'DELETE' && /^\/issues\/[^/]+\/?$/.test(path)) return 'delete'
  return 'edit'
}

const workPaths = ['/teams', '/projects', '/issues', '/labels', '/notifications']

// Runs before every API route, after sign-in. Admin-only routes still check for admins themselves.
export function enforcePermissions(req, res, next) {
  const path = req.path.toLowerCase()
  const user = req.user
  const refuse = key => { throw new HttpError(403, permissionMessages[key]) }
  const under = prefix => path === prefix || path.startsWith(`${prefix}/`)

  if (workPaths.some(under) && !seesWork(user)) refuse('work')
  if (under('/notifications') && !canOpen(user, 'issues')) refuse('work')
  if (under('/people') && !canOpen(user, 'people')) refuse('people')
  if (under('/activity/momentum') && !canOpen(user, 'momentum')) refuse('momentum')
  if (under('/activity/latest') && !canOpen(user, 'people') && !canOpen(user, 'momentum')) refuse('people')
  if (under('/admin/audit') && !canOpen(user, 'audit')) refuse('audit')
  if (under('/issues') && req.method !== 'GET') {
    if (accessOf(user).issues !== 'edit') refuse('view')
    const action = issuePermissionFor(req.method, path)
    if (!allowed(user, action)) refuse(action)
    if (Object.hasOwn(req.body ?? {}, 'assigneeId') && !allowed(user, 'assign')) refuse('assign')
  }
  next()
}
