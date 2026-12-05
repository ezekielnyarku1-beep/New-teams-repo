import { prisma } from './db.js'
import { countEvents, countFeed, inTeams, loadFeed } from './activityFeed.js'
import { addDays } from './cycles.js'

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

const eventLimit = 1000

// When someone with nothing this week was last active in these teams.
async function lastActiveBefore(userId, scope) {
  const [activity, comment] = await Promise.all([
    prisma.issueActivity.findFirst({ where: { actorId: userId, ...scope }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.comment.findFirst({ where: { authorId: userId, ...scope }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
  ])
  return [activity?.createdAt, comment?.createdAt].filter(Boolean).sort((a, b) => b - a)[0]
}

// What each member did in the given teams today and over the last 7 days, and when they were last active there.
// `todayStart` is the start of today in the viewer's timezone.
// `projectIds` limits it to work in those projects, for a viewer whose role only shows them.
export async function loadMomentum({ members, teamWhere, projectIds = null, todayStart }) {
  const weekStart = addDays(todayStart, -6)
  const scope = inTeams(teamWhere, projectIds)
  const rows = await Promise.all(members.map(async member => {
    // One query per table for the week's events. When that is everything (under 1000), the totals and "last active"
    // come from it; only a very busy week falls back to counting in the database, so it is never cut short.
    const events = await loadFeed({ userId: member.id, teamWhere, projectIds, since: weekStart, limit: eventLimit })
    const complete = events.length < eventLimit
    const [week, today] = complete
      ? [countEvents(events, weekStart), countEvents(events, todayStart)]
      : await Promise.all([
        countFeed({ userId: member.id, teamWhere, projectIds, since: weekStart }),
        countFeed({ userId: member.id, teamWhere, projectIds, since: todayStart }),
      ])
    const last = events[0] ? new Date(events[0].at) : await lastActiveBefore(member.id, scope)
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
  return { since: weekStart.toISOString(), members: rows }
}
