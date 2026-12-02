import { Router } from 'express'
import { prisma } from '../db.js'
import { findVisibleTeam, requireAdmin, visibleTeamsWhere } from '../access.js'
import { recordAudit } from '../audit.js'
import { addDays, cycleLengths, cycleState, startOfTodayUtc, syncCycles } from '../cycles.js'
import { HttpError } from '../errors.js'
import { countFeed, loadFeed, readSince } from '../activityFeed.js'
import { calculateProgress } from '../progress.js'
import { loadProgress } from '../progressQueries.js'
import { personSelect, serializeCycleRef, toDateString } from '../serializers.js'
import { isId, readBody, readChoice, readId, readOptionalDate, readTeamKey, readText } from '../validation.js'

export const teamsRouter = Router()

const serializeTeam = (team, progress) => ({
  id: team.id,
  key: team.key,
  name: team.name,
  cycleWeeks: team.cycleWeeks,
  cycleStartDate: toDateString(team.cycleStartDate),
  progress,
})
const readTeamName = value => readText(value, 'Team name', { max: 60 })
async function readCycleChange(team, body) {
  if (body.cycleWeeks === null) return { cycleWeeks: null, cycleStartDate: null }
  if (team.cycleWeeks) throw new HttpError(400, 'Turn cycles off before changing the length or start date.')
  const cycleWeeks = readChoice(body.cycleWeeks, 'Cycle length', cycleLengths)
  const cycleStartDate = readOptionalDate(body.cycleStartDate ?? '', 'Start date')
  const last = await prisma.cycle.findFirst({ where: { teamId: team.id }, orderBy: { number: 'desc' } })
  if (last && cycleStartDate <= last.endDate) {
    throw new HttpError(400, `The first cycle must start after ${toDateString(last.endDate)}, when the last cycle ends.`)
  }
  return { cycleWeeks, cycleStartDate }
}

const loadMembers = teamId =>
  prisma.user.findMany({ where: { memberships: { some: { teamId } } }, ...personSelect, orderBy: { name: 'asc' } })

teamsRouter.get('/', async (request, response) => {
  const teams = await prisma.team.findMany({ where: visibleTeamsWhere(request.user), orderBy: { name: 'asc' } })
  const progress = await loadProgress('teamId', teams.map(team => team.id))
  response.json(teams.map(team => serializeTeam(team, progress.get(team.id))))
})

teamsRouter.get('/:key', async (request, response) => {
  const team = await findVisibleTeam(request.user, request.params.key)
  const [members, progress] = await Promise.all([loadMembers(team.id), loadProgress('teamId', [team.id])])
  response.json({ ...serializeTeam(team, progress.get(team.id)), members })
})

// Seven counts, oldest day first: how many things a member did on each day of the week.
function countByDay(events, weekStart) {
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index).toISOString())
  const counts = days.map(() => 0)
  for (const event of events) {
    const index = days.findLastIndex(start => event.at >= start)
    if (index >= 0) counts[index] += 1
  }
  return counts
}

// Team momentum for managers: what each member did in this team today and over the last 7 days,
// and when they were last active. `today` is the start of today in the viewer's timezone. Admins only.
teamsRouter.get('/:key/momentum', requireAdmin, async (request, response) => {
  const team = await findVisibleTeam(request.user, request.params.key)
  const todayStart = readSince(request.query.today, startOfTodayUtc())
  const weekStart = addDays(todayStart, -6)
  const members = await loadMembers(team.id)
  const teamWhere = { id: team.id }
  const rows = await Promise.all(members.map(async member => {
    // Totals are counted in the database, so a very busy week is never cut short. The loaded events (at most 1000)
    // only draw the 7-day chart and the recent list.
    const [events, week, today, lastActivity, lastComment] = await Promise.all([
      loadFeed({ userId: member.id, teamWhere, since: weekStart, limit: 1000 }),
      countFeed({ userId: member.id, teamWhere, since: weekStart }),
      countFeed({ userId: member.id, teamWhere, since: todayStart }),
      prisma.issueActivity.findFirst({ where: { actorId: member.id, issue: { teamId: team.id } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
      prisma.comment.findFirst({ where: { authorId: member.id, issue: { teamId: team.id } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    ])
    const last = [lastActivity?.createdAt, lastComment?.createdAt].filter(Boolean).sort((a, b) => b - a)[0]
    return {
      ...member,
      actionsToday: today.actions,
      actionsThisWeek: week.actions,
      createdThisWeek: week.created,
      doneThisWeek: week.completed,
      commentsThisWeek: week.comments,
      daily: countByDay(events, weekStart),
      lastActiveAt: last ? last.toISOString() : null,
      recent: events.slice(0, 8),
    }
  }))
  response.json({ team: { key: team.key, name: team.name }, since: weekStart.toISOString(), members: rows })
})

teamsRouter.get('/:key/cycles', async (request, response) => {
  const team = await findVisibleTeam(request.user, request.params.key)
  await syncCycles({ id: team.id })
  const cycles = await prisma.cycle.findMany({ where: { teamId: team.id }, orderBy: { number: 'desc' } })
  const progress = await loadProgress('cycleId', cycles.map(cycle => cycle.id))
  const today = startOfTodayUtc()
  response.json(cycles.map(cycle => ({
    ...serializeCycleRef(cycle),
    state: cycleState(cycle, today),
    progress: progress.get(cycle.id),
  })))
})

teamsRouter.post('/', requireAdmin, async (request, response) => {
  const body = readBody(request)
  const team = await prisma.$transaction(async tx => {
    const created = await tx.team.create({ data: { key: readTeamKey(body.key), name: readTeamName(body.name) } })
    await recordAudit(tx, request.user, 'team.created', `Created team ${created.name} (${created.key})`)
    return created
  })
  response.status(201).json({ ...serializeTeam(team, calculateProgress({})), members: [] })
})

teamsRouter.patch('/:key', requireAdmin, async (request, response) => {
  const body = readBody(request)
  const team = await findVisibleTeam(request.user, request.params.key)
  const data = {
    ...('name' in body && { name: readTeamName(body.name) }),
    ...('cycleWeeks' in body && await readCycleChange(team, body)),
  }
  if (!Object.keys(data).length) throw new HttpError(400, 'There is nothing to change.')
  const updated = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${team.id} FOR NO KEY UPDATE`
    if (data.cycleWeeks === null) {
      // Turning cycles off removes the cycles that have not started. Their issues leave the cycle, and each issue's
      // history says so, the same as moving it by hand.
      const future = await tx.cycle.findMany({ where: { teamId: team.id, startDate: { gt: startOfTodayUtc() } }, select: { id: true, number: true } })
      if (future.length) {
        const names = new Map(future.map(cycle => [cycle.id, `Cycle ${cycle.number}`]))
        const moved = await tx.issue.findMany({ where: { cycleId: { in: [...names.keys()] } }, select: { id: true, cycleId: true } })
        if (moved.length) {
          await tx.issueActivity.createMany({
            data: moved.map(issue => ({ issueId: issue.id, actorId: request.user.id, field: 'cycle', fromValue: names.get(issue.cycleId), toValue: null })),
          })
        }
        await tx.cycle.deleteMany({ where: { id: { in: [...names.keys()] } } })
      }
    }
    if (data.name && data.name !== team.name) {
      await recordAudit(tx, request.user, 'team.renamed', `Renamed team ${team.key} from ${team.name} to ${data.name}`)
    }
    return tx.team.update({ where: { id: team.id }, data })
  }, { maxWait: 10000, timeout: 20000 })
  const progress = await loadProgress('teamId', [team.id])
  response.json(serializeTeam(updated, progress.get(team.id)))
})

teamsRouter.post('/:key/members', requireAdmin, async (request, response) => {
  const userId = readId(readBody(request).userId, 'User')
  const team = await findVisibleTeam(request.user, request.params.key)
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new HttpError(404, 'User not found.')
  if (user.deactivatedAt) throw new HttpError(400, `${user.name} is deactivated. Reactivate them in Users and roles first.`)
  const existing = await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId: team.id, userId } } })
  if (existing) throw new HttpError(409, `${user.name} is already in this team.`)
  await prisma.$transaction([
    prisma.teamMember.create({ data: { teamId: team.id, userId } }),
    recordAudit(prisma, request.user, 'team.member-added', `Added ${user.name} to ${team.name}`),
  ])
  response.status(201).json(await loadMembers(team.id))
})

teamsRouter.delete('/:key/members/:userId', requireAdmin, async (request, response) => {
  const team = await findVisibleTeam(request.user, request.params.key)
  const userId = request.params.userId
  const notMember = new HttpError(404, 'That person is not in this team.')
  if (!isId(userId)) throw notMember
  await prisma.$transaction(async tx => {
    const { count } = await tx.teamMember.deleteMany({ where: { teamId: team.id, userId } })
    if (!count) throw notMember
    await tx.savedView.deleteMany({ where: { teamId: team.id, ownerId: userId, owner: { role: 'MEMBER' } } })
    const user = await tx.user.findUnique({ where: { id: userId }, select: { name: true } })
    // Only team members can be assigned. Their issues here are unassigned (and it shows in each issue's history), so they
    // do not sit with someone who can no longer open them, out of sight of that person's "My issues".
    const assigned = await tx.issue.findMany({ where: { teamId: team.id, assigneeId: userId }, select: { id: true } })
    if (assigned.length) {
      await tx.issue.updateMany({ where: { id: { in: assigned.map(issue => issue.id) } }, data: { assigneeId: null } })
      await tx.issueActivity.createMany({
        data: assigned.map(issue => ({ issueId: issue.id, actorId: request.user.id, field: 'assignee', fromValue: user.name, toValue: null })),
      })
    }
    await recordAudit(tx, request.user, 'team.member-removed', `Removed ${user.name} from ${team.name}`)
  }, { maxWait: 10000, timeout: 20000 })
  response.json(await loadMembers(team.id))
})

// Archiving hides a team, its issues and its projects from everyone. Nothing is deleted, and Settings can restore it.
teamsRouter.post('/:key/archive', requireAdmin, async (request, response) => {
  const team = await findVisibleTeam(request.user, request.params.key)
  const [archived] = await prisma.$transaction([
    prisma.team.update({ where: { id: team.id }, data: { archivedAt: new Date() } }),
    recordAudit(prisma, request.user, 'team.archived', `Archived team ${team.name} (${team.key})`),
  ])
  response.json({ key: archived.key, name: archived.name, archivedAt: archived.archivedAt })
})

teamsRouter.post('/:key/restore', requireAdmin, async (request, response) => {
  const team = await prisma.team.findFirst({ where: { key: request.params.key, archivedAt: { not: null } } })
  if (!team) throw new HttpError(404, 'Archived team not found.')
  const [restored] = await prisma.$transaction([
    prisma.team.update({ where: { id: team.id }, data: { archivedAt: null } }),
    recordAudit(prisma, request.user, 'team.restored', `Restored team ${team.name} (${team.key})`),
  ])
  response.json({ key: restored.key, name: restored.name, archivedAt: null })
})
