import { Router } from 'express'
import { prisma } from '../db.js'
import { requireAdmin } from '../access.js'
import { recordAudit } from '../audit.js'
import { HttpError } from '../errors.js'
import { actionKeys, memberAccess, normalizeAccess, pageKeys, pageLevels } from '../permissions.js'
import { isId, readBody, readBoolean, readIdList, readText } from '../validation.js'

// Custom roles: admins name a role (Viewer, Auditor, Team lead, Client...), choose which pages it can open and how
// (no access, view only, or edit), and optionally limit it to certain projects. Members given the role get exactly that.
// Admins always have full access, so they never get one.
export const rolesRouter = Router()

rolesRouter.use(requireAdmin)

const roleInclude = {
  projects: { select: { id: true, name: true, team: { select: { key: true, name: true } } }, orderBy: { name: 'asc' } },
  _count: { select: { users: true } },
}

const serializeRole = role => ({
  id: role.id,
  name: role.name,
  description: role.description,
  access: normalizeAccess(role.permissions),
  allProjects: role.allProjects,
  projects: role.allProjects ? [] : role.projects,
  memberCount: role._count.users,
})

const pageNames = { overview: 'Overview', issues: 'Issues', projects: 'Projects', people: 'People and activity', momentum: 'Momentum', audit: 'Audit log' }
const levelNames = { none: 'no access', view: 'view only', edit: 'can edit' }
const actionNames = { create: 'Create', edit: 'Edit', assign: 'Assign', delete: 'Delete' }

// A page level or action left out of the request keeps its current value (normal member access, for a new role).
function readAccess(value, current) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new HttpError(400, 'Access must be an object.')
  for (const [key, setting] of Object.entries(value)) {
    if (pageKeys.includes(key)) {
      if (!pageLevels[key].includes(setting)) throw new HttpError(400, `${pageNames[key]} can be: ${pageLevels[key].join(', ')}.`)
    } else if (actionKeys.includes(key)) {
      if (typeof setting !== 'boolean') throw new HttpError(400, `${actionNames[key]} must be true or false.`)
    } else {
      throw new HttpError(400, `Unknown access setting: ${key}.`)
    }
  }
  const access = { ...current, ...value }
  if (pageKeys.every(key => access[key] === 'none')) throw new HttpError(400, 'Give this access level at least one page it can open.')
  return access
}

function readRoleFields(body, { creating, current }) {
  const fields = {}
  if (creating || 'name' in body) fields.name = readText(body.name, 'Role name', { max: 40 })
  if ('description' in body) fields.description = readText(body.description, 'Description', { max: 200, allowEmpty: true })
  if (creating || 'access' in body) fields.permissions = readAccess(body.access ?? {}, current ? normalizeAccess(current.permissions) : memberAccess)
  if ('allProjects' in body) fields.allProjects = readBoolean(body.allProjects, 'All projects')
  if ('projectIds' in body) fields.projectIds = readIdList(body.projectIds, 'Projects', { max: 500 })
  return fields
}

async function checkRoleFields(tx, { name, allProjects, projectIds }, roleId) {
  if (name) {
    // Names are compared ignoring case, so "Viewer" and "viewer" can't both exist and be confused in a picker.
    const clash = await tx.accessRole.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, NOT: { id: roleId ?? '' } } })
    if (clash) throw new HttpError(409, `There is already an access level called ${clash.name}.`)
  }
  if (projectIds?.length) {
    const found = await tx.project.count({ where: { id: { in: projectIds } } })
    if (found !== projectIds.length) throw new HttpError(400, 'One or more of those projects do not exist.')
  }
  if (allProjects === false && !projectIds?.length) {
    throw new HttpError(400, 'Choose at least one project, or let this access level see every project in its teams.')
  }
}

// What an edit changed, in plain words for the audit log.
function describeRoleChanges(before, after) {
  const changes = []
  if (before.name !== after.name) changes.push(`renamed from ${before.name} to ${after.name}`)
  if (before.description !== after.description) changes.push('changed the description')
  const was = normalizeAccess(before.permissions)
  const now = normalizeAccess(after.permissions)
  for (const key of pageKeys) {
    if (was[key] !== now[key]) changes.push(`${pageNames[key]}: ${levelNames[now[key]]}`)
  }
  const names = keys => keys.map(key => actionNames[key]).join(', ')
  const on = actionKeys.filter(key => !was[key] && now[key])
  const off = actionKeys.filter(key => was[key] && !now[key])
  if (on.length) changes.push(`turned on ${names(on)}`)
  if (off.length) changes.push(`turned off ${names(off)}`)
  const projectsOf = role => (role.allProjects ? 'all projects' : role.projects.map(project => project.name).sort().join(', '))
  if (projectsOf(before) !== projectsOf(after)) changes.push(`can now see ${projectsOf(after)}`)
  return changes
}

async function findRole(tx, id) {
  const role = isId(id) && await tx.accessRole.findUnique({ where: { id }, include: roleInclude })
  if (!role) throw new HttpError(404, 'Role not found.')
  return role
}

const transactionOptions = { maxWait: 10000, timeout: 20000 }

rolesRouter.get('/', async (request, response) => {
  const roles = await prisma.accessRole.findMany({ include: roleInclude, orderBy: { name: 'asc' } })
  response.json(roles.map(serializeRole))
})

rolesRouter.post('/', async (request, response) => {
  const { projectIds, allProjects = true, ...fields } = readRoleFields(readBody(request), { creating: true })
  const role = await prisma.$transaction(async tx => {
    await checkRoleFields(tx, { ...fields, allProjects, projectIds }, null)
    const created = await tx.accessRole.create({
      data: { ...fields, allProjects, ...(!allProjects && { projects: { connect: projectIds.map(id => ({ id })) } }) },
      include: roleInclude,
    })
    await recordAudit(tx, request.user, 'role.created', `Created access level ${created.name}`)
    return created
  }, transactionOptions)
  response.status(201).json(serializeRole(role))
})

rolesRouter.patch('/:id', async (request, response) => {
  const body = readBody(request)
  const role = await prisma.$transaction(async tx => {
    const before = await findRole(tx, request.params.id)
    const { projectIds, ...fields } = readRoleFields(body, { creating: false, current: before })
    if (!Object.keys(fields).length && !projectIds) throw new HttpError(400, 'There is nothing to change.')
    const allProjects = fields.allProjects ?? before.allProjects
    // Turning on "all projects" forgets the list; otherwise a new list replaces the old one, or the old one stays.
    const keptIds = projectIds ?? before.projects.map(project => project.id)
    await checkRoleFields(tx, { ...fields, allProjects, projectIds: allProjects ? undefined : keptIds }, before.id)
    const after = await tx.accessRole.update({
      where: { id: before.id },
      data: { ...fields, projects: { set: allProjects ? [] : keptIds.map(id => ({ id })) } },
      include: roleInclude,
    })
    const changes = describeRoleChanges(before, after)
    if (changes.length) await recordAudit(tx, request.user, 'role.updated', `Updated access level ${after.name}: ${changes.join('; ')}`)
    return after
  }, transactionOptions)
  response.json(serializeRole(role))
})

// A role still given to someone can't be deleted: they would silently fall back to different access.
rolesRouter.delete('/:id', async (request, response) => {
  await prisma.$transaction(async tx => {
    const role = await findRole(tx, request.params.id)
    const count = role._count.users
    if (count) {
      throw new HttpError(409, `${count === 1 ? '1 person has' : `${count} people have`} this access level. Give them another one first.`)
    }
    await tx.accessRole.delete({ where: { id: role.id } })
    await recordAudit(tx, request.user, 'role.deleted', `Deleted access level ${role.name}`)
  }, transactionOptions)
  response.status(204).end()
})
