import { csvFileName, downloadCsv, toCsv } from './csv.js'
import { dayMs } from './format.js'

export const auditCategories = [
  { key: 'all', label: 'All events' },
  { key: 'people', label: 'People & access' },
  { key: 'teams', label: 'Teams' },
  { key: 'work', label: 'Projects & labels' },
  { key: 'moderation', label: 'Moderation' },
  { key: 'workspace', label: 'Workspace' },
]

const actionMeta = {
  'user.role': { category: 'people', label: 'Role changed', tone: 'neutral' },
  // Kept so older entries still read well: each person's own switches were replaced by custom roles.
  'user.permissions': { category: 'people', label: 'Permissions updated', tone: 'neutral' },
  'user.access-role': { category: 'people', label: 'Access level changed', tone: 'neutral' },
  'role.created': { category: 'people', label: 'Access level created', tone: 'positive' },
  'role.updated': { category: 'people', label: 'Access level updated', tone: 'neutral' },
  'role.deleted': { category: 'people', label: 'Access level deleted', tone: 'destructive' },
  'user.deactivated': { category: 'people', label: 'Person deactivated', tone: 'destructive' },
  'user.reactivated': { category: 'people', label: 'Person reactivated', tone: 'positive' },
  'team.created': { category: 'teams', label: 'Team created', tone: 'positive' },
  'team.renamed': { category: 'teams', label: 'Team renamed', tone: 'neutral' },
  'team.archived': { category: 'teams', label: 'Team archived', tone: 'destructive' },
  'team.restored': { category: 'teams', label: 'Team restored', tone: 'positive' },
  'team.member-added': { category: 'teams', label: 'Member added', tone: 'neutral' },
  'team.member-removed': { category: 'teams', label: 'Member removed', tone: 'neutral' },
  'project.created': { category: 'work', label: 'Project created', tone: 'positive' },
  'project.updated': { category: 'work', label: 'Project updated', tone: 'neutral' },
  'project.archived': { category: 'work', label: 'Project archived', tone: 'destructive' },
  'project.restored': { category: 'work', label: 'Project restored', tone: 'positive' },
  'label.created': { category: 'work', label: 'Label created', tone: 'positive' },
  'label.renamed': { category: 'work', label: 'Label renamed', tone: 'neutral' },
  'label.deleted': { category: 'work', label: 'Label deleted', tone: 'destructive' },
  'issue.deleted': { category: 'moderation', label: 'Issue deleted', tone: 'destructive' },
  'comment.deleted': { category: 'moderation', label: 'Comment deleted', tone: 'destructive' },
  'workspace.renamed': { category: 'workspace', label: 'Workspace renamed', tone: 'neutral' },
}

const categoryLabels = Object.fromEntries(auditCategories.map(category => [category.key, category.label]))

export function describeAuditAction(action) {
  if (actionMeta[action]) return actionMeta[action]
  const fallback = String(action || 'event').replace(/[._-]+/g, ' ')
  return {
    category: 'workspace',
    label: fallback[0].toUpperCase() + fallback.slice(1),
    tone: 'neutral',
  }
}

export function auditActors(entries) {
  const byId = new Map()
  for (const entry of entries) {
    if (entry.actor?.id && !byId.has(entry.actor.id)) byId.set(entry.actor.id, entry.actor)
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function auditCategoryCounts(entries) {
  const counts = Object.fromEntries(auditCategories.map(category => [category.key, 0]))
  counts.all = entries.length
  for (const entry of entries) {
    const { category } = describeAuditAction(entry.action)
    counts[category] = (counts[category] ?? 0) + 1
  }
  return counts
}

export function filterAuditEntries(entries, { query = '', category = 'all', actorId = 'all', destructiveOnly = false } = {}) {
  const needle = query.trim().toLowerCase()
  return entries.filter(entry => {
    const meta = describeAuditAction(entry.action)
    if (category !== 'all' && meta.category !== category) return false
    if (actorId !== 'all' && entry.actor?.id !== actorId) return false
    if (destructiveOnly && meta.tone !== 'destructive') return false
    if (!needle) return true
    const haystack = `${entry.summary} ${entry.actor?.name ?? ''} ${meta.label} ${entry.action}`.toLowerCase()
    return haystack.includes(needle)
  })
}

export function summarizeAuditEntries(entries, now = Date.now()) {
  const cutoff = now - dayMs
  let last24h = 0
  let destructive = 0
  const actors = new Set()
  for (const entry of entries) {
    if (new Date(entry.createdAt).getTime() >= cutoff) last24h += 1
    if (describeAuditAction(entry.action).tone === 'destructive') destructive += 1
    if (entry.actor?.id) actors.add(entry.actor.id)
  }
  return { total: entries.length, actors: actors.size, last24h, destructive }
}

export function auditEntriesToCsv(entries) {
  const header = ['Timestamp', 'Action', 'Category', 'Severity', 'Actor', 'Summary']
  const rows = entries.map(entry => {
    const meta = describeAuditAction(entry.action)
    return [
      entry.createdAt,
      meta.label,
      categoryLabels[meta.category] ?? meta.category,
      meta.tone === 'destructive' ? 'Destructive' : meta.tone === 'positive' ? 'Additive' : 'Change',
      entry.actor?.name ?? '',
      entry.summary,
    ]
  })
  return toCsv([header, ...rows])
}

export function exportAuditCsv(entries, now = new Date()) {
  downloadCsv(csvFileName('audit-log', now), auditEntriesToCsv(entries))
}
