import { Router } from 'express'
import { prisma } from '../db.js'
import { findVisibleTeam, visibleProjectsWhere } from '../access.js'
import { requirePermission } from '../permissions.js'
import { recordAudit } from '../audit.js'
import { HttpError } from '../errors.js'
import { loadProgress } from '../progressQueries.js'
import { personSelect, serializeProject, teamSelect } from '../serializers.js'
import { isId, readBody, readOptionalDate, readOptionalId, readTeamKey, readText } from '../validation.js'

export const projectsRouter = Router()

const projectInclude = { team: teamSelect, owner: personSelect }

async function serializeWithProgress(projects) {
  const progress = await loadProgress('projectId', projects.map(project => project.id))
  return projects.map(project => serializeProject(project, progress.get(project.id)))
}

async function findVisibleProject(user, id) {
  const project = isId(id) && await prisma.project.findFirst({
    where: { AND: [{ id }, visibleProjectsWhere(user)] },
    include: projectInclude,
  })
  if (!project) throw new HttpError(404, 'Project not found.')
  return project
}

function readProjectFields(body, { creating }) {
  const fields = {}
  if (creating || 'name' in body) fields.name = readText(body.name, 'Project name', { max: 80 })
  if ('description' in body) fields.description = readText(body.description, 'Description', { max: 5000, allowEmpty: true, keepSpaces: true })
  if ('ownerId' in body) fields.ownerId = readOptionalId(body.ownerId, 'Owner')
  if ('startDate' in body) fields.startDate = readOptionalDate(body.startDate, 'Start date')
  if ('targetDate' in body) fields.targetDate = readOptionalDate(body.targetDate, 'Target date')
  return fields
}

async function checkProjectFields(teamId, { ownerId, startDate, targetDate }) {
  if (ownerId) {
    const membership = await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId, userId: ownerId } } })
    if (!membership) throw new HttpError(400, 'The owner must be a member of the team.')
  }
  if (startDate && targetDate && startDate > targetDate) {
    throw new HttpError(400, 'The target date cannot be before the start date.')
  }
}

const dayOf = date => (date ? date.toISOString().slice(0, 10) : null)

// What an edit changed, in plain words for the audit log. Only fields that really changed are named.
function describeProjectChanges(before, after) {
  const changes = []
  if (before.name !== after.name) changes.push(`renamed from ${before.name} to ${after.name}`)
  if (before.description !== after.description) changes.push('changed the description')
  if ((before.owner?.id ?? null) !== (after.owner?.id ?? null)) changes.push(after.owner ? `set the owner to ${after.owner.name}` : 'removed the owner')
  if (dayOf(before.startDate) !== dayOf(after.startDate)) changes.push(after.startDate ? `set the start date to ${dayOf(after.startDate)}` : 'removed the start date')
  if (dayOf(before.targetDate) !== dayOf(after.targetDate)) changes.push(after.targetDate ? `set the target date to ${dayOf(after.targetDate)}` : 'removed the target date')
  return changes
}

projectsRouter.get('/', async (request, response) => {
  const where = { ...visibleProjectsWhere(request.user), archivedAt: null }
  if (typeof request.query.team === 'string') where.team.key = request.query.team
  const projects = await prisma.project.findMany({
    where,
    include: projectInclude,
    orderBy: { createdAt: 'asc' },
  })
  response.json(await serializeWithProgress(projects))
})

projectsRouter.get('/:id', async (request, response) => {
  const project = await findVisibleProject(request.user, request.params.id)
  const [serialized] = await serializeWithProgress([project])
  response.json(serialized)
})

projectsRouter.post('/', requirePermission('project.manage'), async (request, response) => {
  const body = readBody(request)
  const team = await findVisibleTeam(request.user, readTeamKey(body.teamKey))
  const fields = readProjectFields(body, { creating: true })
  await checkProjectFields(team.id, fields)
  const project = await prisma.$transaction(async tx => {
    const created = await tx.project.create({ data: { ...fields, teamId: team.id }, include: projectInclude })
    await recordAudit(tx, request.user, 'project.created', `Created project ${created.name} in ${team.name}`)
    return created
  })
  const [serialized] = await serializeWithProgress([project])
  response.status(201).json(serialized)
})

projectsRouter.patch('/:id', requirePermission('project.manage'), async (request, response) => {
  const body = readBody(request)
  const project = await findVisibleProject(request.user, request.params.id)
  const fields = readProjectFields(body, { creating: false })
  await checkProjectFields(project.teamId, {
    ownerId: fields.ownerId === project.ownerId ? null : fields.ownerId,
    startDate: 'startDate' in fields ? fields.startDate : project.startDate,
    targetDate: 'targetDate' in fields ? fields.targetDate : project.targetDate,
  })
  const updated = await prisma.$transaction(async tx => {
    const saved = await tx.project.update({ where: { id: project.id }, data: fields, include: projectInclude })
    const changes = describeProjectChanges(project, saved)
    if (changes.length) {
      await recordAudit(tx, request.user, 'project.updated', `Updated project ${saved.name} in ${project.team.name}: ${changes.join('; ')}`)
    }
    return saved
  })
  const [serialized] = await serializeWithProgress([updated])
  response.json(serialized)
})

// Archived projects leave the project lists and pickers; their page still opens, and their issues keep the project.
async function setArchived(request, response, archived) {
  const project = await findVisibleProject(request.user, request.params.id)
  if (Boolean(project.archivedAt) === archived) {
    throw new HttpError(409, archived ? 'This project is already archived.' : 'This project is not archived.')
  }
  const [updated] = await prisma.$transaction([
    prisma.project.update({ where: { id: project.id }, data: { archivedAt: archived ? new Date() : null }, include: projectInclude }),
    recordAudit(prisma, request.user, archived ? 'project.archived' : 'project.restored',
      `${archived ? 'Archived' : 'Restored'} project ${project.name} in ${project.team.name}`),
  ])
  const [serialized] = await serializeWithProgress([updated])
  response.json(serialized)
}

projectsRouter.post('/:id/archive', requirePermission('project.manage'), (request, response) => setArchived(request, response, true))
projectsRouter.post('/:id/restore', requirePermission('project.manage'), (request, response) => setArchived(request, response, false))
