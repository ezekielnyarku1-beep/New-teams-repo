import { canOpen } from '../permissions.js'
import { Router } from 'express'
import { prisma } from '../db.js'
import {
  findVisibleIssue,
  findVisibleTeam,
  isAdmin,
  limitedProjectIds,
  lockVisibleIssue,
  teamKeyOf,
  visibleIssuesWhere,
  visibleTeamsWhere,
} from '../access.js'
import { recordAudit } from '../audit.js'
import { syncCycles } from '../cycles.js'
import { HttpError } from '../errors.js'
import { IssuePriority, IssueStatus, IssueType } from '../generated/prisma/enums.ts'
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
const types = Object.values(IssueType)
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
  if ('type' in body) fields.type = readChoice(body.type, 'Type', types)
  if ('assigneeId' in body) fields.assigneeId = readOptionalId(body.assigneeId, 'Assignee')
  if ('projectId' in body) fields.projectId = readOptionalId(body.projectId, 'Project')
  if ('cycleId' in body) fields.cycleId = readOptionalId(body.cycleId, 'Cycle')
  if ('dueDate' in body) fields.dueDate = readOptionalDate(body.dueDate, 'Due date')
  if ('progress' in body) fields.progress = readOptionalPercent(body.progress, 'Progress')
  if ('labelIds' in body) fields.labelIds = readIdList(body.labelIds, 'Labels')
  if ('parentId' in body) fields.parentId = readOptionalId(body.parentId, 'Parent issue')
  return fields
}

// For a member whose role limits them to certain projects: the parent and sub-issues they may not see are left out,
// so an issue never shows the title of one they can't open.
function trimToScope(user, issue) {
  const projectIds = limitedProjectIds(user)
  if (!projectIds) return issue
  const inScope = related => projectIds.includes(related.projectId)
  return {
    ...issue,
    parent: issue.parent && inScope(issue.parent) ? issue.parent : null,
    children: issue.children.filter(inScope),
  }
}

// A member limited to certain projects must keep each issue in one of them, or it would vanish from their view.
function checkProjectScope(user, fields, { creating }) {
  const projectIds = limitedProjectIds(user)
  if (!projectIds || (!creating && !('projectId' in fields))) return
  if (!fields.projectId) throw new HttpError(400, 'Choose a project. Your access level only lets you see issues in certain projects.')
  if (!projectIds.includes(fields.projectId)) throw new HttpError(400, 'Your access level doesn’t include that project.')
}

issuesRouter.get('/', async (request, response) => {
  const { team, project, cycle, assignee, search } = request.query
  const searching = typeof search === 'string' && search.trim() !== ''
  const where = visibleIssuesWhere(request.user)
  if (typeof team === 'string') where.team.key = team
  // Kept apart from the role's own project limit, so asking for one project can never widen what someone sees.
  if (project !== undefined) where.AND = [{ projectId: readOptionalId(project, 'Project') }]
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
  response.json(issues.map(issue => serializeIssue(trimToScope(request.user, issue))))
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
  checkProjectScope(request.user, fields, { creating: true })
  const issue = await prisma.$transaction(async tx => {
    await checkIssueReferences(tx, team.id, fields, { actor: request.user })
    const created = await createIssue(tx, { ...fields, teamId: team.id, actorId: request.user.id }, issueInclude)
    await notifyAssignee(tx, { issueId: created.id, assigneeId: created.assigneeId, actorId: request.user.id })
    return created
  }, { maxWait: 10000, timeout: 20000 })
  response.status(201).json(serializeIssue(trimToScope(request.user, issue)))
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
    checkProjectScope(request.user, fields, { creating: false })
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
  response.json(serializeIssue(trimToScope(request.user, updated)))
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

// The full issue as this person may see it.
async function issueDetail(user, identifier) {
  const issue = await findVisibleIssue(user, identifier, issueDetailInclude)
  const result = serializeIssueDetail(trimToScope(user, issue))
  // Without People and activity in their role the history is left out, and the page is told so it can say it is hidden.
  result.activityHidden = !canOpen(user, 'people')
  if (result.activityHidden) result.activity = []
  return result
}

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
