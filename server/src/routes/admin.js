import { Router } from 'express'
import { prisma } from '../db.js'
import { requirePermission } from '../permissions.js'
import { personSelect } from '../serializers.js'
import { visibleTeamsWhere } from '../access.js'
import { loadFeed, maxFeedDays } from '../activityFeed.js'
import { addDays } from '../dates.js'

// Reads for Settings: archived teams (so they can be restored), for admins, and the audit log, for admins and anyone
// whose role includes it (checked in permissions.js before this runs).
export const adminRouter = Router()

const auditPageSize = 300

// Archived teams, so they can be restored. (Projects are deleted, not archived.)
adminRouter.get('/archived', requirePermission('teams.manage'), async (request, response) => {
  const teams = await prisma.team.findMany({ where: { archivedAt: { not: null } }, orderBy: { archivedAt: 'desc' } })
  response.json({
    teams: teams.map(team => ({ id: team.id, key: team.key, name: team.name, archivedAt: team.archivedAt })),
  })
})

// The action an issue event is filed under in the audit log.
function activityAction(event) {
  if (event.kind === 'commented') return 'comment.added'
  if (event.kind === 'created') return 'issue.created'
  if (event.field === 'deleted') return 'issue.removed'
  if (event.field === 'status' && event.toValue === 'DONE') return 'issue.completed'
  return 'issue.updated'
}

// One log of everything: changes made in Settings (`kind: 'admin'`, with a summary written when they happened) and
// everyone's work on issues (`kind: 'activity'`: created, changed, completed, commented), newest first. Issue work is
// limited to the teams the reader can see, and to the last maxFeedDays days.
adminRouter.get('/audit', async (request, response) => {
  const [entries, events] = await Promise.all([
    prisma.auditEntry.findMany({
      include: { actor: personSelect },
      orderBy: { createdAt: 'desc' },
      take: auditPageSize,
    }),
    loadFeed({ everyone: true, teamWhere: visibleTeamsWhere(request.user), since: addDays(new Date(), -maxFeedDays), limit: auditPageSize }),
  ])
  const log = [
    ...entries.map(entry => ({
      id: entry.id,
      kind: 'admin',
      action: entry.action,
      summary: entry.summary,
      createdAt: entry.createdAt.toISOString(),
      actor: entry.actor,
    })),
    // `action` replaces the feed's own kind (created, changed, commented).
    ...events.map(({ id, at, actor, kind, ...event }) => ({
      ...event,
      id,
      kind: 'activity',
      action: activityAction({ kind, ...event }),
      createdAt: at,
      actor,
    })),
  ]
  response.json(log.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, auditPageSize))
})
