import { Activity, CircleDot, Folder, ShieldCheck } from 'lucide-react'

// Every permission a role can grant, grouped as the role editor shows them. Mirrors server/src/permissions.js: the
// server only accepts these keys. `needs` is the permission that must come with it.
export const permissionGroups = [
  {
    key: 'issues',
    label: 'Issues',
    icon: CircleDot,
    permissions: [
      { key: 'issue.view', label: 'See issues', description: 'Open My issues, boards, cycles and the issues in their teams.', denied: 'see issues' },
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
    icon: Folder,
    permissions: [
      { key: 'project.view', label: 'See projects', description: 'Open project lists and project pages in their teams.', denied: 'see projects' },
      { key: 'project.manage', label: 'Manage projects', description: 'Create, edit, archive and restore projects.', denied: 'manage projects', needs: 'project.view' },
    ],
  },
  {
    key: 'insight',
    label: 'Activity and reports',
    icon: Activity,
    permissions: [
      { key: 'activity.view', label: 'See activity', description: 'Activity pages for people, and the history of changes on issues.', denied: 'see activity' },
      { key: 'momentum.view', label: 'See team momentum', description: 'What everyone did today and this week.', denied: 'see team momentum' },
      { key: 'audit.view', label: 'See the audit log', description: 'Everything admins changed in Settings.', denied: 'see the audit log' },
      { key: 'audit.export', label: 'Export the audit log', description: 'Download the audit log as a spreadsheet.', denied: 'export the audit log', needs: 'audit.view' },
    ],
  },
  {
    key: 'admin',
    label: 'Administration',
    icon: ShieldCheck,
    permissions: [
      { key: 'members.manage', label: 'Manage people', description: 'Give people roles, and deactivate or restore them.', denied: 'manage people' },
      { key: 'roles.manage', label: 'Manage roles', description: 'Create and edit roles like this one.', denied: 'manage roles' },
      { key: 'teams.manage', label: 'Manage teams', description: 'Create and archive teams, choose who is in them, and see every team.', denied: 'manage teams' },
      { key: 'labels.manage', label: 'Manage labels', description: 'Create, rename and delete labels.', denied: 'manage labels' },
      { key: 'content.moderate', label: 'Moderate', description: 'Delete anyone’s issues and comments.', denied: 'delete other people’s work' },
      { key: 'workspace.manage', label: 'Manage the workspace', description: 'Rename the workspace.', denied: 'change the workspace' },
    ],
  },
]

export const allPermissions = permissionGroups.flatMap(group => group.permissions)
export const permissionLabel = Object.fromEntries(allPermissions.map(permission => [permission.key, permission.label]))

// Ticking one also ticks what it needs; unticking one also unticks what needs it.
export function togglePermission(selected, key, on) {
  const next = new Set(selected)
  if (on) {
    next.add(key)
    const needs = allPermissions.find(permission => permission.key === key)?.needs
    if (needs) next.add(needs)
  } else {
    next.delete(key)
    for (const permission of allPermissions) if (permission.needs === key) next.delete(permission.key)
  }
  return allPermissions.map(permission => permission.key).filter(each => next.has(each))
}
