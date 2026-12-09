import { prisma } from './db.js'
import { HttpError } from './errors.js'
import { personSelect } from './serializers.js'

// Everything a member does inside the app, read from what is already recorded:
// issue activity (create and every field change) plus comments.

const issueRefSelect = { select: { id: true, number: true, title: true, status: true, team: { select: { key: true } } } }
const excerpt = text => (text.length > 140 ? `${text.slice(0, 140)}…` : text)

export const maxFeedDays = 30

// Reads an ISO time the browser sends for "start of today" in the viewer's timezone. Falls back to UTC midnight.
export function readSince(value, fallback) {
  if (value === undefined) return fallback
  const date = new Date(String(value))
  if (Number.isNaN(date.getTime())) throw new HttpError(400, 'Start time must be a date.')
  return date
}

// Work in the given teams, including work on issues that were deleted later (their rows keep the team they were in).
export const inTeams = teamWhere => ({ OR: [{ issue: { team: teamWhere } }, { issueId: null, team: teamWhere }] })

// The issue an entry is about. A deleted issue is described from what was saved when it was deleted.
const issueRef = entry => (entry.issue
  ? { identifier: `${entry.issue.team.key}-${entry.issue.number}`, title: entry.issue.title, status: entry.issue.status, deleted: false }
  : { identifier: entry.issueKey, title: entry.issueTitle, status: null, deleted: true })

// Pass `everyone: true` instead of a userId for the work of every person in those teams (the audit log); each event
// then also says who did it.
export async function loadFeed({ userId, everyone = false, teamWhere, since, limit = 500 }) {
  if (!everyone && !userId) throw new Error('loadFeed needs a userId, or everyone: true.')
  const scope = inTeams(teamWhere)
  const actor = everyone && personSelect
  const [activities, comments] = await Promise.all([
    prisma.issueActivity.findMany({
      where: { ...(!everyone && { actorId: userId }), createdAt: { gte: since }, ...scope },
      include: { issue: issueRefSelect, actor },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
    prisma.comment.findMany({
      where: { ...(!everyone && { authorId: userId }), createdAt: { gte: since }, ...scope },
      include: { issue: issueRefSelect, author: actor },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
  ])
  return [
    ...activities.map(entry => ({
      id: entry.id,
      kind: entry.field === null ? 'created' : 'changed',
      at: entry.createdAt.toISOString(),
      field: entry.field,
      fromValue: entry.fromValue,
      toValue: entry.toValue,
      issue: issueRef(entry),
      ...(everyone && { actor: entry.actor }),
    })),
    ...comments.map(comment => ({
      id: comment.id,
      kind: 'commented',
      at: comment.createdAt.toISOString(),
      // A deleted comment still counts as work done, but its text is gone.
      body: comment.deletedAt ? null : excerpt(comment.body),
      deleted: Boolean(comment.deletedAt),
      issue: issueRef(comment),
      ...(everyone && { actor: comment.author }),
    })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit)
}

// True totals for the same period as loadFeed, which stops at `limit` events. Without these, a busy member's page would
// show the cap (500) as their number of actions.
export async function countFeed({ userId, teamWhere, since }) {
  const activityWhere = { actorId: userId, createdAt: { gte: since }, ...inTeams(teamWhere) }
  const [activities, completed, created, comments] = await Promise.all([
    prisma.issueActivity.count({ where: activityWhere }),
    prisma.issueActivity.count({ where: { ...activityWhere, field: 'status', toValue: 'DONE' } }),
    prisma.issueActivity.count({ where: { ...activityWhere, field: null } }),
    prisma.comment.count({ where: { authorId: userId, createdAt: { gte: since }, ...inTeams(teamWhere) } }),
  ])
  return { actions: activities + comments, completed, created, comments, updates: activities - completed }
}

// The same totals as countFeed, worked out from events loadFeed already returned, without asking the database again.
// Only exact when loadFeed returned everything, so callers check `events.length < limit` first and use countFeed if not.
export function countEvents(events, since) {
  const from = since.toISOString()
  const inPeriod = events.filter(event => event.at >= from)
  const comments = inPeriod.filter(event => event.kind === 'commented').length
  const completed = inPeriod.filter(event => event.field === 'status' && event.toValue === 'DONE').length
  const created = inPeriod.filter(event => event.kind === 'created').length
  const activities = inPeriod.length - comments
  return { actions: inPeriod.length, completed, created, comments, updates: activities - completed }
}

// When the newest thing happened anywhere: a change, a new comment, or an edited or deleted comment.
// Open pages ask for this every few seconds and reload their activity only when it moves.
export async function latestActivityAt() {
  const [activity, comment] = await Promise.all([
    prisma.issueActivity.aggregate({ _max: { createdAt: true } }),
    prisma.comment.aggregate({ _max: { updatedAt: true } }),
  ])
  const times = [activity._max.createdAt, comment._max.updatedAt].filter(Boolean)
  return times.length ? new Date(Math.max(...times)).toISOString() : null
}
