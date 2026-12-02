import { allowed } from '../permissions.js'
import { Router } from 'express'
import { prisma } from '../db.js'
import { findVisibleIssue, findVisibleTeam, hideUnseenIssueKeys, isAdmin, lockVisibleIssue, teamKeyOf, visibleTeamKeys, visibleTeamsWhere } from '../access.js'
import { recordAudit } from '../audit.js'
import { syncCycles } from '../cycles.js'
import { HttpError } from '../errors.js'
import { IssuePriority, IssueStatus } from '../generated/prisma/enums.ts'
import { checkIssueReferences, createIssue, describeChanges, findMentions, notifyAssignee, notifyPeople } from '../issues.js'
import {
  creationActivity,
  issueDetailInclude,
  issueInclude,
  personSelect,
  serializeComment,
  serializeIssue,
  serializeIssueDetail,
} from '../serializers.js'
import {
  isId,
  readBody,
  readChoice,
  readId,
  readIdList,
  readOptionalDate,
  readOptionalId,
  readOptionalPercent,
  readTeamKey,
  readText,
} from '../validation.js'

export const issuesRouter = Router()

const statuses = Object.values(IssueStatus)
const priorities = Object.values(IssuePriority)
const searchLimit = 20
const identifierSearch = /^([a-z][a-z0-9]{1,9})-(\d{1,9})$/i

// Search (the Ctrl K menu): titles containing the text, or the issue whose ID was typed. Returns the newest matches only.
function issueSearch(value) {
  const text = String(value).trim().slice(0, 100)
  const id = identifierSearch.exec(text)
  return [
    { title: { contains: text, mode: 'insensitive' } },
    ...(id ? [{ number: Number(id[2]), team: { key: id[1].toUpperCase() } }] : []),
  ]
}

function readIssueFields(body, { creating }) {
  const fields = {}
  if (creating || 'title' in body) fields.title = readText(body.title, 'Title', { max: 200 })
  if (creating || 'status' in body) fields.status = readChoice(body.status, 'Status', statuses)
  if ('description' in body) fields.description = readText(body.description, 'Description', { max: 10000, allowEmpty: true, keepSpaces: true })
  if ('priority' in body) fields.priority = readChoice(body.priority, 'Priority', priorities)
  if ('assigneeId' in body) fields.assigneeId = readOptionalId(body.assigneeId, 'Assignee')
  if ('projectId' in body) fields.projectId = readOptionalId(body.projectId, 'Project')
  if ('cycleId' in body) fields.cycleId = readOptionalId(body.cycleId, 'Cycle')
  if ('dueDate' in body) fields.dueDate = readOptionalDate(body.dueDate, 'Due date')
  if ('progress' in body) fields.progress = readOptionalPercent(body.progress, 'Progress')
  if ('labelIds' in body) fields.labelIds = readIdList(body.labelIds, 'Labels')
  if ('parentId' in body) fields.parentId = readOptionalId(body.parentId, 'Parent issue')
  return fields
}

issuesRouter.get('/', async (request, response) => {
  const { team, project, cycle, assignee, search } = request.query
  const searching = typeof search === 'string' && search.trim() !== ''
  const where = { team: visibleTeamsWhere(request.user) }
  if (typeof team === 'string') where.team.key = team
  if (project !== undefined) where.projectId = readOptionalId(project, 'Project')
  if (cycle !== undefined) where.cycleId = readId(cycle, 'Cycle')
  await syncCycles(where.team)
  if (assignee === 'me') where.assigneeId = request.user.id
  if (searching) where.OR = issueSearch(search)
  const issues = await prisma.issue.findMany({
    where,
    include: issueInclude,
    orderBy: searching ? [{ updatedAt: 'desc' }] : [{ status: 'asc' }, { number: 'desc' }],
    ...(searching && { take: searchLimit }),
  })
  response.json(issues.map(serializeIssue))
})

issuesRouter.get('/:identifier', async (request, response) => {
  const teamKey = teamKeyOf(request.params.identifier)
  if (teamKey) await syncCycles({ ...visibleTeamsWhere(request.user), key: teamKey })
  response.json(await issueDetail(request.user, request.params.identifier))
})

issuesRouter.post('/', async (request, response) => {
  const body = readBody(request)
  const team = await findVisibleTeam(request.user, readTeamKey(body.teamKey))
  const fields = readIssueFields(body, { creating: true })
  const issue = await prisma.$transaction(async tx => {
    await checkIssueReferences(tx, team.id, fields, { actor: request.user })
    const created = await createIssue(tx, { ...fields, teamId: team.id, actorId: request.user.id }, issueInclude)
    await notifyAssignee(tx, { issueId: created.id, assigneeId: created.assigneeId, actorId: request.user.id })
    return created
  }, { maxWait: 10000, timeout: 20000 })
  response.status(201).json(serializeIssue(issue))
})

// Fields that point at other records; changing one means the response has to read those records again.
const linkedFields = ['assigneeId', 'projectId', 'cycleId', 'parentId']

issuesRouter.patch('/:identifier', async (request, response) => {
  const body = readBody(request)

  const after = await prisma.$transaction(async tx => {
    // Visibility comes first, so someone who cannot see the issue gets "not found" whatever they sent.
    const issueId = await lockVisibleIssue(tx, request.user, request.params.identifier)
    const { labelIds, ...fields } = readIssueFields(body, { creating: false })
    if (!Object.keys(fields).length && !labelIds) throw new HttpError(400, 'There is nothing to change.')
    const before = await tx.issue.findUnique({ where: { id: issueId }, include: issueInclude })
    await checkIssueReferences(tx, before.teamId, { ...fields, labelIds }, { issueId: before.id, actor: request.user })
    // A change to plain fields (status, priority, title, description, due date, progress) cannot change anything the
    // response shows from other tables, so the issue is not read back; that saves a round trip on the most common edits.
    const plainChange = !labelIds && !Object.keys(fields).some(field => linkedFields.includes(field))
    const updated = plainChange
      ? { ...before, ...fields, ...await tx.issue.update({ where: { id: before.id }, data: fields, select: { updatedAt: true } }) }
      : await tx.issue.update({
        where: { id: before.id },
        data: { ...fields, ...(labelIds && { labels: { set: labelIds.map(id => ({ id })) } }) },
        include: issueInclude,
      })
    if (updated.assigneeId !== before.assigneeId) {
      await notifyAssignee(tx, { issueId: before.id, assigneeId: updated.assigneeId, actorId: request.user.id })
    }
    const changes = describeChanges(before, updated)
    if (changes.length) {
      await tx.issueActivity.createMany({
        data: changes.map(change => ({
          ...change,
          issueId: before.id,
          actorId: request.user.id,
          createdAt: updated.updatedAt,
        })),
      })
    }
    return { updated, before }
  }, { maxWait: 10000, timeout: 20000 })
  const { updated, before } = after
  // A new assignee already gets an "assigned" notification, so only tell an unchanged assignee about the new status.
  if (updated.status !== before.status && updated.assigneeId === before.assigneeId) {
    await notifyPeople(prisma, { issueId: updated.id, actorId: request.user.id, type: 'STATUS_CHANGED', userIds: [updated.assigneeId] })
  }
  response.json(serializeIssue(updated))
})

issuesRouter.delete('/:identifier', async (request, response) => {
  const issue = await findVisibleIssue(request.user, request.params.identifier, { activities: creationActivity })
  if (!isAdmin(request.user) && issue.activities[0]?.actorId !== request.user.id) {
    throw new HttpError(403, 'Only admins and the person who created this issue can delete it.')
  }
  // People's work on the issue stays in their activity: the history and comments remember which issue it was,
  // and the deletion itself is recorded as something the deleter did.
  const snapshot = { issueKey: request.params.identifier.toUpperCase(), issueTitle: issue.title, teamId: issue.teamId }
  await prisma.$transaction([
    prisma.issueActivity.updateMany({ where: { issueId: issue.id }, data: snapshot }),
    prisma.comment.updateMany({ where: { issueId: issue.id }, data: snapshot }),
    prisma.issue.delete({ where: { id: issue.id } }),
    prisma.issueActivity.create({ data: { ...snapshot, actorId: request.user.id, field: 'deleted' } }),
    recordAudit(prisma, request.user, 'issue.deleted', `Deleted issue ${request.params.identifier}: ${issue.title}`),
  ])
  response.status(204).end()
})

const issueId = identifier => readText(identifier, 'Issue ID', { max: 30 }).toUpperCase()
// The full issue as this person may see it: linked issues and history from teams they cannot see are left out.
async function issueDetail(user, identifier) {
  const [issue, visibleKeys] = await Promise.all([
    findVisibleIssue(user, identifier, issueDetailInclude(visibleTeamsWhere(user))),
    visibleTeamKeys(user),
  ])
  const result = serializeIssueDetail(issue, entry => hideUnseenIssueKeys(entry, visibleKeys))
  // With Activity turned off the history is left out, and the page is told so it can say it is hidden, not empty.
  result.activityHidden = !allowed(user, 'activity')
  if (result.activityHidden) result.activity = []
  return result
}

// Marks this issue as blocked by another one you can see (any team). An issue cannot block itself, and two issues
// cannot block each other.
issuesRouter.post('/:identifier/blocked-by', async (request, response) => {
  const body = readBody(request)
  const blocked = await findVisibleIssue(request.user, request.params.identifier)
  const blockerKey = issueId(body.identifier)
  const blocker = await findVisibleIssue(request.user, blockerKey)
  if (blocker.id === blocked.id) throw new HttpError(400, 'An issue cannot block itself.')
  const pair = { blockerId: blocker.id, blockedId: blocked.id }
  const created = await prisma.$transaction(async tx => {
    // Both rows are locked, always in the same order, so two people linking A→B and B→A at once cannot both get in,
    // and two identical requests at once see each other's link instead of failing.
    const [first, second] = [blocker.id, blocked.id].sort()
    await tx.$queryRaw`SELECT id FROM "Issue" WHERE id IN (${first}, ${second}) ORDER BY id FOR UPDATE`
    const reverse = await tx.issueBlock.findUnique({ where: { blockerId_blockedId: { blockerId: blocked.id, blockedId: blocker.id } } })
    if (reverse) throw new HttpError(400, `${blockerKey} is already blocked by this issue.`)
    if (await tx.issueBlock.findUnique({ where: { blockerId_blockedId: pair } })) return false
    await tx.issueBlock.create({ data: pair })
    await tx.issueActivity.create({ data: { issueId: blocked.id, actorId: request.user.id, field: 'blockedBy', toValue: blockerKey } })
    return true
  })
  response.status(created ? 201 : 200).json(await issueDetail(request.user, request.params.identifier))
})

issuesRouter.delete('/:identifier/blocked-by/:blocker', async (request, response) => {
  const blocked = await findVisibleIssue(request.user, request.params.identifier)
  const blockerKey = issueId(request.params.blocker)
  const blocker = await findVisibleIssue(request.user, blockerKey)
  const { count } = await prisma.issueBlock.deleteMany({ where: { blockerId: blocker.id, blockedId: blocked.id } })
  if (count) {
    await prisma.issueActivity.create({ data: { issueId: blocked.id, actorId: request.user.id, field: 'blockedBy', fromValue: blockerKey } })
  }
  response.json(await issueDetail(request.user, request.params.identifier))
})

issuesRouter.post('/:identifier/comments', async (request, response) => {
  const body = readBody(request)
  const issue = await findVisibleIssue(request.user, request.params.identifier)
  const text = readText(body.body, 'Comment', { max: 5000 })
  // Saving the comment and the two lookups for notifications run at the same time. The author is the person posting,
  // so they are not read back. Notifications are extras: a failed lookup only means fewer people are told.
  const [saved, members, earlierAuthors] = await Promise.all([
    prisma.comment.create({ data: { issueId: issue.id, authorId: request.user.id, body: text } }),
    prisma.user.findMany({ where: { memberships: { some: { teamId: issue.teamId } } }, select: { id: true, name: true } })
      .catch(error => { console.error('Could not load team members for @mentions:', error); return [] }),
    prisma.comment.findMany({ where: { issueId: issue.id, deletedAt: null }, select: { authorId: true }, distinct: ['authorId'] })
      .catch(error => { console.error('Could not work out who to tell about a comment:', error); return [] }),
  ])
  const comment = { ...saved, author: { id: request.user.id, name: request.user.name } }
  const mentioned = findMentions(text, members)
  // The assignee and everyone who commented before hear about it, unless they were already told by a mention.
  const followers = [issue.assigneeId, ...earlierAuthors.map(earlier => earlier.authorId)].filter(id => !mentioned.includes(id))
  await Promise.all([
    notifyPeople(prisma, { issueId: issue.id, actorId: request.user.id, type: 'MENTIONED', userIds: mentioned }),
    notifyPeople(prisma, { issueId: issue.id, actorId: request.user.id, type: 'COMMENTED', userIds: followers }),
  ])
  response.status(201).json(serializeComment(comment))
})

async function findComment(user, identifier, commentId) {
  const issue = await findVisibleIssue(user, identifier)
  const comment = isId(commentId) && await prisma.comment.findFirst({ where: { id: commentId, issueId: issue.id, deletedAt: null }, include: { author: personSelect } })
  if (!comment) throw new HttpError(404, 'Comment not found.')
  return comment
}

issuesRouter.patch('/:identifier/comments/:commentId', async (request, response) => {
  const comment = await findComment(request.user, request.params.identifier, request.params.commentId)
  if (comment.authorId !== request.user.id) throw new HttpError(403, 'Only the person who wrote this comment can edit it.')
  const body = readText(readBody(request).body, 'Comment', { max: 5000 })
  if (body === comment.body) return response.json(serializeComment(comment))
  // The edit shows in the author's activity as well as on the comment.
  const [updated] = await prisma.$transaction([
    prisma.comment.update({ where: { id: comment.id }, data: { body }, include: { author: personSelect } }),
    prisma.issueActivity.create({ data: { issueId: comment.issueId, actorId: request.user.id, field: 'comment' } }),
  ])
  response.json(serializeComment(updated))
})

// The author can delete their own comment; admins can delete anyone's, and that goes in the audit log.
issuesRouter.delete('/:identifier/comments/:commentId', async (request, response) => {
  const comment = await findComment(request.user, request.params.identifier, request.params.commentId)
  const own = comment.authorId === request.user.id
  if (!own && !isAdmin(request.user)) throw new HttpError(403, 'Only admins and the person who wrote this comment can delete it.')
  await prisma.$transaction([
    // Kept without its text, so the author's activity still shows that they commented.
    prisma.comment.update({ where: { id: comment.id }, data: { deletedAt: new Date(), body: '' } }),
    ...(own ? [] : [recordAudit(prisma, request.user, 'comment.deleted', `Deleted a comment by ${comment.author.name} on ${request.params.identifier}`)]),
  ])
  response.status(204).end()
})
