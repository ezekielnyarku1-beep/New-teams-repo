import { Router } from 'express'
import { prisma } from '../db.js'
import { requirePermission } from '../permissions.js'
import { personSelect, teamSelect, toDateString } from '../serializers.js'

// Reads for Settings: what is archived (so it can be restored), for admins, and the audit log, for admins and anyone
// whose role includes it (checked in permissions.js before this runs).
export const adminRouter = Router()

const auditPageSize = 100

adminRouter.get('/archived', requirePermission('teams.manage', 'project.manage'), async (request, response) => {
  const [teams, projects] = await Promise.all([
    prisma.team.findMany({ where: { archivedAt: { not: null } }, orderBy: { archivedAt: 'desc' } }),
    prisma.project.findMany({
      where: { archivedAt: { not: null }, team: { archivedAt: null } },
      include: { team: teamSelect },
      orderBy: { archivedAt: 'desc' },
    }),
  ])
  response.json({
    teams: teams.map(team => ({ id: team.id, key: team.key, name: team.name, archivedAt: team.archivedAt })),
    projects: projects.map(project => ({
      id: project.id,
      name: project.name,
      team: project.team,
      targetDate: toDateString(project.targetDate),
      archivedAt: project.archivedAt,
    })),
  })
})

adminRouter.get('/audit', async (request, response) => {
  const entries = await prisma.auditEntry.findMany({
    include: { actor: personSelect },
    orderBy: { createdAt: 'desc' },
    take: auditPageSize,
  })
  response.json(entries.map(entry => ({
    id: entry.id,
    action: entry.action,
    summary: entry.summary,
    createdAt: entry.createdAt,
    actor: entry.actor,
  })))
})
