import { Activity, CircleDot, Folder, Gauge, LayoutGrid, Pencil, Plus, ScrollText, Trash2, UserRoundPlus } from 'lucide-react'

// The pages a custom role can open, with the levels each allows (mirrors server/src/permissions.js).
export const rolePages = [
  { key: 'overview', label: 'Overview', icon: LayoutGrid, levels: ['none', 'view'], description: 'The home page with their open work.' },
  { key: 'issues', label: 'Issues', icon: CircleDot, levels: ['none', 'view', 'edit'], description: 'My issues, team issues, boards and cycles.' },
  { key: 'projects', label: 'Projects', icon: Folder, levels: ['none', 'view'], description: 'Project lists and project pages.' },
  { key: 'people', label: 'People and activity', icon: Activity, levels: ['none', 'view'], description: 'Activity pages and the history of changes on issues.' },
  { key: 'momentum', label: 'Team momentum', icon: Gauge, levels: ['none', 'view'], description: 'What everyone did today and this week.' },
  { key: 'audit', label: 'Audit log', icon: ScrollText, levels: ['none', 'view'], description: 'Everything admins changed. Only admins can export it.' },
]
export const levelLabels = { none: 'No access', view: 'View only', edit: 'Can edit' }

// What someone who can edit issues may do there.
export const issueActions = [
  { key: 'create', label: 'Create', icon: Plus, description: 'Add new issues and sub-issues.' },
  { key: 'edit', label: 'Edit', icon: Pencil, description: 'Change issues, write comments, and add links and files.' },
  { key: 'assign', label: 'Assign', icon: UserRoundPlus, description: 'Choose who an issue is assigned to.' },
  { key: 'delete', label: 'Delete', icon: Trash2, description: 'Delete issues they created.' },
]

const allActions = Object.fromEntries(issueActions.map(action => [action.key, true]))
const noPages = Object.fromEntries(rolePages.map(page => [page.key, 'none']))

// Starting points in the role form.
export const rolePresets = [
  {
    id: 'member',
    label: 'Normal member',
    access: { ...noPages, overview: 'view', issues: 'edit', projects: 'view', people: 'view', ...allActions },
  },
  {
    id: 'viewer',
    label: 'View only',
    access: { ...noPages, overview: 'view', issues: 'view', projects: 'view', ...allActions },
  },
  {
    id: 'auditor',
    label: 'Auditor',
    access: { ...noPages, audit: 'view', ...allActions },
  },
]
