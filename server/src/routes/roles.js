import { Router } from 'express'
import { prisma } from '../db.js'
import { recordAudit } from '../audit.js'
import { HttpError } from '../errors.js'
import {
  allPermissions,
  canGrant,
  cleanPermissions,
  defaultRoleId,
  isLockedRole,
  permissionGroups,
  permissionsOfRole,
  requirePermission,
  systemRoles,
} from '../permissions.js'
import { readBody, readText } from '../validation.js'

// Roles: a name and a set of permissions. Super admin, Admin, Lead, Member, Viewer and Auditor are built in
// (systemRoles). Super admin and Admin can't be changed; the others can have their permissions changed but keep their names; admins add as many of their own
// as they like. Nobody can put a permission into a role that they don't have themselves.
export const rolesRouter = Router()

// Settings → Users reads the list to offer roles; changing roles needs roles.manage.
rolesRouter.get('/', requirePermission('roles.manage', 'members.manage'), async (request, response) => {
  const roles = await prisma.role.findMany({ include: roleInclude })
  const order = role => {
    const builtIn = systemRoles.findIndex(system => system.id === role.id)
    return builtIn === -1 ? systemRoles.length : builtIn
  }
  roles.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name))
  response.json(roles.map(serializeRole))
})

rolesRouter.use(requirePermission('roles.manage'))

const roleInclude = { _count: { select: { users: true } } }

const serializeRole = role => ({
  id: role.id,
  key: role.key ?? null,
  name: role.name,
  description: role.description,
  permissions: permissionsOfRole(role),
  builtIn: Boolean(role.key),
  locked: isLockedRole(role),
  isDefault: role.id === defaultRoleId,
  memberCount: role._count.users,
})

const labelOf = Object.fromEntries(permissionGroups.flatMap(group => group.permissions).map(permission => [permission.key, permission.label]))
const names = keys => keys.map(key => labelOf[key]).join(', ')

function readPermissions(value) {
  if (!Array.isArray(value)) throw new HttpError(400, 'Permissions must be a list.')
  const unknown = value.find(key => !allPermissions.includes(key))
  if (unknown !== undefined) throw new HttpError(400, `Unknown permission: ${unknown}.`)
  const permissions = cleanPermissions(value)
  if (!permissions.length) throw new HttpError(400, 'Give this role at least one permission.')
  return permissions
}

function readRoleFields(body, { creating }) {
  const fields = {}
  if (creating || 'name' in body) fields.name = readText(body.name, 'Role name', { max: 40 })
  if ('description' in body) fields.description = readText(body.description, 'Description', { max: 200, allowEmpty: true })
  if (creating || 'permissions' in body) fields.permissions = readPermissions(body.permissions ?? [])
  return fields
}

// Names are compared ignoring case, so "Viewer" and "viewer" can't both exist and be confused in a picker.
async function checkName(tx, name, roleId) {
  const clash = name && await tx.role.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, NOT: { id: roleId ?? '' } } })
  if (clash) throw new HttpError(409, `There is already a role called ${clash.name}.`)
}

function requireGrantable(user, permissions) {
  if (!canGrant(user, permissions)) {
    const missing = permissions.filter(key => !canGrant(user, [key])).map(key => labelOf[key])
    throw new HttpError(403, `You can’t give a role permissions you don’t have yourself: ${missing.join(', ')}.`)
  }
}

// What an edit changed, in plain words for the audit log.
function describeRoleChanges(before, after) {
  const changes = []
  if (before.name !== after.name) changes.push(`renamed from ${before.name} to ${after.name}`)
  if (before.description !== after.description) changes.push('changed the description')
  const added = after.permissions.filter(key => !before.permissions.includes(key))
  const removed = before.permissions.filter(key => !after.permissions.includes(key))
  if (added.length) changes.push(`added ${names(added)}`)
  if (removed.length) changes.push(`removed ${names(removed)}`)
  return changes
}

async function findRole(tx, id) {
  const role = typeof id === 'string' && id.length <= 60 && await tx.role.findUnique({ where: { id }, include: roleInclude })
  if (!role) throw new HttpError(404, 'Role not found.')
  return role
}

const transactionOptions = { maxWait: 10000, timeout: 20000 }

rolesRouter.post('/', async (request, response) => {
  const fields = readRoleFields(readBody(request), { creating: true })
  requireGrantable(request.user, fields.permissions)
  const role = await prisma.$transaction(async tx => {
    await checkName(tx, fields.name, null)
    const created = await tx.role.create({ data: fields, include: roleInclude })
    await recordAudit(tx, request.user, 'role.created', `Created role ${created.name}: ${names(created.permissions)}`)
    return created
  }, transactionOptions)
  response.status(201).json(serializeRole(role))
})

rolesRouter.patch('/:id', async (request, response) => {
  const body = readBody(request)
  const role = await prisma.$transaction(async tx => {
    const before = await findRole(tx, request.params.id)
    if (isLockedRole(before)) throw new HttpError(400, `${before.name} always has the same permissions, so it can’t be changed.`)
    const fields = readRoleFields(body, { creating: false })
    if (!Object.keys(fields).length) throw new HttpError(400, 'There is nothing to change.')
    if (before.key && fields.name !== undefined && fields.name !== before.name) {
      throw new HttpError(400, `${before.name} is a built-in role, so it keeps its name.`)
    }
    // Both what the role could do and what it will do: someone can't strip power they don't hold either.
    requireGrantable(request.user, [...permissionsOfRole(before), ...(fields.permissions ?? [])])
    await checkName(tx, fields.name, before.id)
    const after = await tx.role.update({ where: { id: before.id }, data: fields, include: roleInclude })
    const changes = describeRoleChanges({ ...before, permissions: permissionsOfRole(before) }, { ...after, permissions: permissionsOfRole(after) })
    if (changes.length) await recordAudit(tx, request.user, 'role.updated', `Updated role ${after.name}: ${changes.join('; ')}`)
    return after
  }, transactionOptions)
  response.json(serializeRole(role))
})

// Built-in roles stay. A role still given to someone can't be deleted: they would silently get different access.
rolesRouter.delete('/:id', async (request, response) => {
  await prisma.$transaction(async tx => {
    const role = await findRole(tx, request.params.id)
    if (role.key) throw new HttpError(400, `${role.name} is a built-in role, so it can’t be deleted.`)
    const count = role._count.users
    if (count) {
      throw new HttpError(409, `${count === 1 ? '1 person has' : `${count} people have`} this role. Give them another role first.`)
    }
    requireGrantable(request.user, permissionsOfRole(role))
    await tx.role.delete({ where: { id: role.id } })
    await recordAudit(tx, request.user, 'role.deleted', `Deleted role ${role.name}`)
  }, transactionOptions)
  response.status(204).end()
})
