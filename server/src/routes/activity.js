import { Router } from 'express'
import { prisma } from '../db.js'
import { limitedProjectIds, visibleTeamsWhere } from '../access.js'
import { latestActivityAt, readSince } from '../activityFeed.js'
import { startOfTodayUtc } from '../cycles.js'
import { loadMomentum } from '../momentum.js'
import { personSelect } from '../serializers.js'

export const activityRouter = Router()

// When anything last happened. Activity pages ask every few seconds and reload only when this moves, so managers
// see new work almost as soon as it is done. It holds a time only, never what happened or who did it.
activityRouter.get('/latest', async (request, response) => {
  response.set('Cache-Control', 'no-store')
  response.json({ at: await latestActivityAt() })
})

// Momentum across every team the viewer can see: each active member once, with what they did in any of those teams.
// Admins and anyone whose role includes momentum (checked in permissions.js before this runs).
activityRouter.get('/momentum', async (request, response) => {
  const teamWhere = visibleTeamsWhere(request.user)
  const todayStart = readSince(request.query.today, startOfTodayUtc())
  const members = await prisma.user.findMany({
    where: { deactivatedAt: null, memberships: { some: { team: teamWhere } } },
    ...personSelect,
    orderBy: { name: 'asc' },
  })
  response.json({ team: null, ...await loadMomentum({ members, teamWhere, projectIds: limitedProjectIds(request.user), todayStart }) })
})
