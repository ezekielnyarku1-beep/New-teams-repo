// Mirrors server/src/permissions.js so the app hides what the server would refuse. Each person has one role; /api/me
// sends its name and the list of permissions it grants. The server checks every request on its own.
import { permissionGroups } from './permissionItems.js'

const definitionOf = Object.fromEntries(permissionGroups.flatMap(group => group.permissions).map(permission => [permission.key, permission]))

export const can = (me, permission) => Boolean(me?.permissions?.includes(permission))
// Can they do everything in this list? Used to offer only roles someone is allowed to give.
export const canAll = (me, permissions) => permissions.every(permission => can(me, permission))

// The pages, and the permission each needs. `work` is anything that shows issues and projects.
const pagePermission = {
  overview: 'issue.view',
  issues: 'issue.view',
  projects: 'project.view',
  people: 'activity.view',
  momentum: 'momentum.view',
  audit: 'audit.view',
}
export function canOpen(me, page) {
  if (page === 'work') return can(me, 'issue.view') || can(me, 'project.view')
  return can(me, pagePermission[page])
}

// Auditors (anyone who reads the audit log but runs nothing in Settings) get the log in the app itself, in the main
// sidebar, instead of having to go into Settings for it. Admins keep it in Settings with the rest of what they run.
export const auditInApp = me => can(me, 'audit.view') && !['members.manage', 'roles.manage', 'teams.manage'].some(permission => can(me, permission))

// Where someone lands after signing in: the first page their role lets them open.
export function homePath(me) {
  if (!me?.permissions) return '/overview'
  if (canOpen(me, 'overview')) return '/overview'
  if (canOpen(me, 'projects')) return '/projects'
  if (canOpen(me, 'people')) return `/people/${me.id}`
  if (canOpen(me, 'momentum')) return '/momentum'
  if (canOpen(me, 'audit')) return auditInApp(me) ? '/audit' : '/settings/audit'
  return '/settings/personal'
}

// In the same words the server uses.
export const deniedMessage = permission => `Your role doesn’t let you ${definitionOf[permission]?.denied ?? 'do this'}.`
const pageDenied = { work: 'issue.view', ...pagePermission }
export const pageDeniedMessage = page => deniedMessage(pageDenied[page])

// Owner and Admin are built in and can't be edited; the rest are what admins made of them.
export const isLockedRole = role => role?.key === 'owner' || role?.key === 'admin'

// The Settings pages and the permissions that open them: any one is enough. Preferences is everyone's (its Labels section needs labels.manage).
export const settingsPermissions = {
  users: ['members.manage', 'roles.manage'],
  teams: ['teams.manage'],
  audit: ['audit.view'],
}
