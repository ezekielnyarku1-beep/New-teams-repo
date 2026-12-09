import { HttpError } from './errors.js'

// Role-based access: each person has one role, and a role is a set of the permissions below. The list is fixed: admins
// combine permissions into roles but never invent new ones. Teams decide where a permission applies: people only see
// the work of teams they belong to (unless they can manage teams).
//
// Each permission: key, label (shown in the role editor), what it allows, and what someone without it is told.
export const permissionGroups = [
  {
    key: 'issues',
    label: 'Issues',
    permissions: [
      { key: 'issue.view', label: 'See issues', description: 'Open My issues, boards and the issues in their teams.', denied: 'see issues' },
      { key: 'issue.create', label: 'Create issues', description: 'Add new issues and sub-issues.', denied: 'create issues', needs: 'issue.view' },
      { key: 'issue.edit', label: 'Edit issues', description: 'Change status, priority, dates, links and files, and drag cards on the board.', denied: 'change issues', needs: 'issue.view' },
      { key: 'issue.assign', label: 'Assign issues', description: 'Choose who an issue is assigned to.', denied: 'assign issues', needs: 'issue.view' },
      { key: 'issue.delete', label: 'Delete their own issues', description: 'Delete issues they created.', denied: 'delete issues', needs: 'issue.view' },
      { key: 'comment.write', label: 'Write comments', description: 'Comment on issues and edit their own comments.', denied: 'write comments', needs: 'issue.view' },
    ],
  },
  {
    key: 'projects',
    label: 'Projects',
    permissions: [
      { key: 'project.view', label: 'See projects', description: 'Open project lists and project pages in their teams.', denied: 'see projects' },
      { key: 'project.manage', label: 'Manage projects', description: 'Create, edit and delete projects.', denied: 'manage projects', needs: 'project.view' },
    ],
  },
  {
    key: 'insight',
    label: 'Activity and reports',
    permissions: [
      { key: 'activity.view', label: 'See activity', description: 'Activity pages for people.', denied: 'see activity' },
      { key: 'momentum.view', label: 'See team momentum', description: 'What everyone did today and this week.', denied: 'see team momentum' },
      { key: 'audit.view', label: 'See the audit log', description: 'Everything people did: work on issues, comments and changes in Settings.', denied: 'see the audit log' },
      { key: 'audit.export', label: 'Export the audit log', description: 'Download the audit log as a spreadsheet.', denied: 'export the audit log', needs: 'audit.view' },
    ],
  },
  {
    key: 'admin',
    label: 'Administration',
    permissions: [
      { key: 'members.manage', label: 'Manage people', description: 'Give people roles, and deactivate or restore them.', denied: 'manage people' },
      { key: 'roles.manage', label: 'Manage roles', description: 'Create and edit roles like this one.', denied: 'manage roles' },
      { key: 'teams.manage', label: 'Manage teams', description: 'Create and archive teams, choose who is in them, and see every team.', denied: 'manage teams' },
      { key: 'labels.manage', label: 'Manage labels', description: 'Create, rename and delete labels.', denied: 'manage labels' },
      { key: 'content.moderate', label: 'Moderate', description: 'Delete anyone’s issues and comments.', denied: 'delete other people’s work' },
    ],
  },
]

const definitions = permissionGroups.flatMap(group => group.permissions)
const definitionOf = Object.fromEntries(definitions.map(permission => [permission.key, permission]))
export const allPermissions = definitions.map(permission => permission.key)

// Only owners have these, so admins can't change owners or give anyone owner power (see canGrant).
export const ownerOnlyPermissions = ['audit.export']

// The built-in roles. Super admin (key "owner") and Admin take their permissions from here, always, so nobody can edit them into a lockout,
// and permissions added later reach them without a migration. The rest start with these and can be edited. Listed in
// the order Settings shows them, most power first. Kept in step with prisma/migrations/20261207120000_workspace_roles
// and 20261209130000_more_built_in_roles, renamed in 20261209140000_owner_to_super_admin, Auditor trimmed in 20261209150000_auditor_only_audit_log.
export const systemRoles = [
  { id: 'role_owner', key: 'owner', name: 'Super admin', description: 'Full control, including managing admins and exporting the audit log.', permissions: [] },
  { id: 'role_admin', key: 'admin', name: 'Admin', description: 'Everything except managing super admins and exporting the audit log.', permissions: [] },
  {
    id: 'role_lead',
    key: 'lead',
    name: 'Lead',
    description: 'Runs a team: everything a Member does, plus projects, labels, team momentum and removing anyone’s issues or comments.',
    permissions: ['issue.view', 'issue.create', 'issue.edit', 'issue.assign', 'issue.delete', 'comment.write', 'project.view', 'project.manage', 'activity.view', 'momentum.view', 'labels.manage', 'content.moderate'],
  },
  {
    id: 'role_member',
    key: 'member',
    name: 'Member',
    description: 'Works on issues in their teams. New people get this role.',
    permissions: ['issue.view', 'issue.create', 'issue.edit', 'issue.assign', 'issue.delete', 'comment.write', 'project.view', 'activity.view'],
  },
  {
    id: 'role_viewer',
    key: 'viewer',
    name: 'Viewer',
    description: 'Can look at issues and projects in their teams, but not change them.',
    permissions: ['issue.view', 'project.view'],
  },
  {
    id: 'role_auditor',
    key: 'auditor',
    name: 'Auditor',
    description: 'Checks what happened in the audit log, and nothing else.',
    permissions: ['audit.view'],
  },
]
export const ownerRoleId = 'role_owner'
export const defaultRoleId = 'role_member'
export const isLockedRole = role => role?.key === 'owner' || role?.key === 'admin'

// Known permissions only, each with what it needs (no "create issues" without "see issues"), in the list's order.
export function cleanPermissions(list) {
  const chosen = new Set(Array.isArray(list) ? list : [])
  return allPermissions.filter(key => chosen.has(key) && (!definitionOf[key].needs || chosen.has(definitionOf[key].needs)))
}

// What a role allows.
export function permissionsOfRole(role) {
  if (role?.key === 'owner') return allPermissions
  if (role?.key === 'admin') return allPermissions.filter(key => !ownerOnlyPermissions.includes(key))
  return cleanPermissions(role?.permissions)
}

// What this person may do. Works for the signed-in user (whose permissions are worked out on every request) and for
// anyone read with their role.
export const permissionsOf = user => user.permissions ?? permissionsOfRole(user.role)
export const can = (user, permission) => permissionsOf(user).includes(permission)
// Issues and projects both show work (teams, issues, projects), so either lets someone read it.
export const seesWork = user => can(user, 'issue.view') || can(user, 'project.view')

// Nobody can hand out more power than they have: a role can be given, edited or taken away only by someone who holds
// every permission in it. This is what stops an admin making themselves (or anyone) an owner.
export const canGrant = (user, permissions) => permissions.every(key => can(user, key))

export const deniedMessage = permission => `Your role doesn’t let you ${definitionOf[permission]?.denied ?? 'do this'}.`
export const refuse = permission => { throw new HttpError(403, deniedMessage(permission)) }

// Route guard: the person needs at least one of these permissions.
export function requirePermission(...permissions) {
  return (request, response, next) => {
    if (!permissions.some(permission => can(request.user, permission))) refuse(permissions[0])
    next()
  }
}

// Which permission a change to issues needs. Deleting someone else's issue or comment needs content.moderate instead,
// which the route checks, since only it knows who wrote what.
export function issuePermissionFor(method, path) {
  if (method === 'POST' && /^\/issues\/?$/.test(path)) return 'issue.create'
  if (method === 'DELETE' && /^\/issues\/[^/]+\/?$/.test(path)) return 'issue.delete'
  if (/^\/issues\/[^/]+\/comments(\/|$)/.test(path)) return 'comment.write'
  return 'issue.edit'
}

const workPaths = ['/teams', '/projects', '/issues', '/labels', '/notifications']

// Runs before every API route, after sign-in, so no route can forget a check. Settings routes also guard themselves
// with requirePermission.
export function enforcePermissions(req, res, next) {
  const path = req.path.toLowerCase()
  const user = req.user
  const under = prefix => path === prefix || path.startsWith(`${prefix}/`)
  const reading = req.method === 'GET'
  // Settings screens read teams, projects and labels to manage them, even for someone who doesn't see issues.
  const managesWork = ['teams.manage', 'labels.manage', 'project.manage'].some(permission => can(user, permission))

  if (workPaths.some(under) && reading && !seesWork(user) && !managesWork) refuse('issue.view')
  if (under('/notifications') && !can(user, 'issue.view')) refuse('issue.view')
  if (under('/people') && !can(user, 'activity.view')) refuse('activity.view')
  if (under('/activity/momentum') && !can(user, 'momentum.view')) refuse('momentum.view')
  if (under('/activity/latest') && !can(user, 'activity.view') && !can(user, 'momentum.view')) refuse('activity.view')
  if (under('/admin/audit') && !can(user, 'audit.view')) refuse('audit.view')
  if (under('/issues') && !reading) {
    const permission = issuePermissionFor(req.method, path)
    const moderating = req.method === 'DELETE' && can(user, 'content.moderate')
    if (!can(user, permission) && !moderating) refuse(permission)
    if (Object.hasOwn(req.body ?? {}, 'assigneeId') && !can(user, 'issue.assign')) refuse('issue.assign')
  }
  next()
}
