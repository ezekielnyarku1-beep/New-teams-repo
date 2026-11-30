import { isAdmin } from './access.js'
import { recordAudit } from './audit.js'
import { startOfTodayUtc } from './cycles.js'
import { HttpError } from './errors.js'
import { toDateString } from './serializers.js'

export async function createIssue(tx, { teamId, actorId, labelIds = [], ...fields }, include) {
  const team = await tx.team.update({
    where: { id: teamId },
    data: { nextIssueNumber: { increment: 1 } },
  })
  return tx.issue.create({
    data: {
      ...fields,
      teamId,
      number: team.nextIssueNumber - 1,
      labels: { connect: labelIds.map(id => ({ id })) },
      activities: { create: { actorId } },
    },
    include,
  })
}

export async function checkIssueReferences(tx, teamId, { assigneeId, projectId, cycleId, labelIds, parentId }, { issueId, actor } = {}) {
  if (parentId) await checkParent(tx, teamId, parentId, issueId)
  if (assigneeId) {
    const membership = await tx.teamMember.findUnique({ where: { teamId_userId: { teamId, userId: assigneeId } } })
    // Admins see every team without being in it. Assigning themselves joins the team, so assignees stay team members.
    if (!membership && actor && assigneeId === actor.id && isAdmin(actor)) await joinTeam(tx, teamId, actor)
    else if (!membership) throw new HttpError(400, 'The assignee must be a member of the team.')
  }
  if (projectId) {
    const project = await tx.project.findFirst({ where: { id: projectId, teamId, archivedAt: null } })
    if (!project) throw new HttpError(400, 'The project must belong to the same team and not be archived.')
  }
  if (cycleId) {
    const cycle = await tx.cycle.findFirst({
      where: { id: cycleId, teamId, endDate: { gte: startOfTodayUtc() }, team: { cycleWeeks: { not: null } } },
    })
    if (!cycle) throw new HttpError(400, 'Pick a current or upcoming cycle from the same team, with cycles turned on.')
  }
  if (labelIds?.length) {
    const found = await tx.label.count({ where: { id: { in: labelIds } } })
    if (found !== labelIds.length) throw new HttpError(400, 'One or more labels do not exist.')
  }
}

async function joinTeam(tx, teamId, user) {
  const { count } = await tx.teamMember.createMany({ data: [{ teamId, userId: user.id }], skipDuplicates: true })
  if (!count) return
  const team = await tx.team.findUnique({ where: { id: teamId }, select: { name: true } })
  await recordAudit(tx, user, 'team.member-added', `${user.name} joined ${team.name} by assigning themselves an issue`)
}

// A parent must be in the same team, and an issue can never end up inside its own sub-issues.
async function checkParent(tx, teamId, parentId, issueId) {
  if (parentId === issueId) throw new HttpError(400, 'An issue cannot be its own parent.')
  let current = await tx.issue.findFirst({ where: { id: parentId, teamId }, select: { parentId: true } })
  if (!current) throw new HttpError(400, 'The parent issue must be in the same team.')
  for (let depth = 0; issueId && current?.parentId && depth < 50; depth++) {
    if (current.parentId === issueId) throw new HttpError(400, 'An issue cannot be moved under one of its own sub-issues.')
    current = await tx.issue.findUnique({ where: { id: current.parentId }, select: { parentId: true } })
  }
}

const issueKey = issue => (issue ? `${issue.team.key}-${issue.number}` : null)
const joinNames = labels => labels.map(label => label.name).sort().join(', ') || null
const cycleName = cycle => (cycle ? `Cycle ${cycle.number}` : null)

export async function notifyAssignee(tx, { issueId, assigneeId, actorId }) {
  if (assigneeId && assigneeId !== actorId) {
    await tx.notification.create({ data: { userId: assigneeId, actorId, issueId, type: 'ASSIGNED' } })
  }
}

// Notifications are extras: if they cannot be saved, the comment or change itself still goes through and the problem is only logged.
export async function notifyPeople(db, { issueId, actorId, type, userIds }) {
  const recipients = [...new Set(userIds.filter(id => id && id !== actorId))]
  if (!recipients.length) return
  try {
    await db.notification.createMany({ data: recipients.map(userId => ({ userId, actorId, issueId, type })) })
  } catch (error) {
    console.error(`Could not save ${type} notifications:`, error)
  }
}

// Tells the assignee and everyone who commented earlier. Never throws, so a saved comment is never reported as failed.
export async function notifyAboutComment(db, { issueId, commentId, actorId, assigneeId, skipUserIds = [] }) {
  try {
    const earlier = await db.comment.findMany({
      where: { issueId, id: { not: commentId } },
      select: { authorId: true },
      distinct: ['authorId'],
    })
    const userIds = [assigneeId, ...earlier.map(comment => comment.authorId)].filter(id => !skipUserIds.includes(id))
    await notifyPeople(db, { issueId, actorId, type: 'COMMENTED', userIds })
  } catch (error) {
    console.error('Could not work out who to tell about a comment:', error)
  }
}

export function describeChanges(before, after) {
  const comparisons = [
    ['title', before.title, after.title],
    ['status', before.status, after.status],
    ['priority', before.priority, after.priority],
    ['assignee', before.assignee?.name ?? null, after.assignee?.name ?? null],
    ['project', before.project?.name ?? null, after.project?.name ?? null],
    ['cycle', cycleName(before.cycle), cycleName(after.cycle)],
    ['dueDate', toDateString(before.dueDate), toDateString(after.dueDate)],
    ['labels', joinNames(before.labels), joinNames(after.labels)],
    ['parent', issueKey(before.parent), issueKey(after.parent)],
  ]
  const changes = comparisons
    .filter(([, fromValue, toValue]) => fromValue !== toValue)
    .map(([field, fromValue, toValue]) => ({ field, fromValue, toValue }))
  if (before.description !== after.description) changes.push({ field: 'description', fromValue: null, toValue: null })
  return changes
}

// People named as "@Full Name" in a comment. A name only counts when it ends at a space or punctuation, so "@Ann"
// does not match "@Anna Lee". Matching ignores case.
export function findMentions(body, people) {
  const text = body.toLowerCase()
  return people
    .filter(person => {
      const name = person.name.trim().toLowerCase()
      if (!name) return false
      for (let at = text.indexOf(`@${name}`); at !== -1; at = text.indexOf(`@${name}`, at + 1)) {
        const before = at === 0 ? '' : text[at - 1]
        const after = text[at + 1 + name.length] ?? ''
        if ((before === '' || /[\s(]/.test(before)) && (after === '' || /[\s.,!?;:)]/.test(after))) return true
      }
      return false
    })
    .map(person => person.id)
}
