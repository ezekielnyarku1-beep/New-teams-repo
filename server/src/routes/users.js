import { permissionKeys } from '../permissions.js'
import { Router } from 'express'
import { prisma } from '../db.js'
import { requireAdmin } from '../access.js'
import { recordAudit } from '../audit.js'
import { HttpError } from '../errors.js'
import { Role } from '../generated/prisma/enums.ts'
import { serializeUser, teamSelect } from '../serializers.js'
import { isId, readBody, readChoice } from '../validation.js'

export const usersRouter = Router()

usersRouter.use(requireAdmin)

const userInclude = { memberships: { include: { team: teamSelect }, orderBy: { team: { name: 'asc' } } } }
const serializeWithTeams = user => ({ ...serializeUser(user), teams: user.memberships.map(membership => membership.team) })
const roleNames = { ADMIN: 'Admin', MEMBER: 'Member' }
const transactionOptions = { maxWait: 10000, timeout: 20000 }

// Locks the admin rows so two admins demoting or deactivating each other at once cannot leave the workspace with none.
async function lockActiveAdmins(tx) {
  return tx.$queryRaw`SELECT id FROM "User" WHERE role = 'ADMIN' AND "deactivatedAt" IS NULL FOR UPDATE`
}

async function findUser(tx, id) {
  const user = isId(id) && await tx.user.findUnique({ where: { id } })
  if (!user) throw new HttpError(404, 'User not found.')
  return user
}

usersRouter.get('/', async (request, response) => {
  const users = await prisma.user.findMany({ include: userInclude, orderBy: { name: 'asc' } })
  response.json(users.map(serializeWithTeams))
})

usersRouter.patch('/:id', async (request, response) => {
  const role = readChoice(readBody(request).role, 'Role', Object.values(Role))
  const updated = await prisma.$transaction(async tx => {
    const admins = await lockActiveAdmins(tx)
    const user = await findUser(tx, request.params.id)
    if (user.role === 'ADMIN' && role === 'MEMBER' && !user.deactivatedAt && admins.length <= 1) {
      throw new HttpError(400, 'There must be at least one admin.')
    }
    if (role === 'MEMBER') {
      await tx.savedView.deleteMany({ where: { ownerId: user.id, team: { is: { members: { none: { userId: user.id } } } } } })
    }
    if (role !== user.role) await recordAudit(tx, request.user, 'user.role', `Changed ${user.name}’s role to ${roleNames[role]}`)
    return tx.user.update({ where: { id: user.id }, data: { role }, include: userInclude })
  }, transactionOptions)
  response.json(serializeWithTeams(updated))
})

// Deactivating removes someone from every team and stops them signing in. Their issues, comments and history stay.
usersRouter.post('/:id/deactivate', async (request, response) => {
  const updated = await prisma.$transaction(async tx => {
    const admins = await lockActiveAdmins(tx)
    const user = await findUser(tx, request.params.id)
    if (user.id === request.user.id) throw new HttpError(400, 'You can’t deactivate your own account.')
    if (user.deactivatedAt) throw new HttpError(409, `${user.name} is already deactivated.`)
    if (user.role === 'ADMIN' && admins.length <= 1) throw new HttpError(400, 'There must be at least one admin.')
    await tx.teamMember.deleteMany({ where: { userId: user.id } })
    await tx.savedView.deleteMany({ where: { ownerId: user.id } })
    await recordAudit(tx, request.user, 'user.deactivated', `Deactivated ${user.name} (${user.email})`)
    return tx.user.update({ where: { id: user.id }, data: { deactivatedAt: new Date() }, include: userInclude })
  }, transactionOptions)
  response.json(serializeWithTeams(updated))
})

usersRouter.post('/:id/reactivate', async (request, response) => {
  const updated = await prisma.$transaction(async tx => {
    const user = await findUser(tx, request.params.id)
    if (!user.deactivatedAt) throw new HttpError(409, `${user.name} is already active.`)
    await recordAudit(tx, request.user, 'user.reactivated', `Reactivated ${user.name} (${user.email})`)
    return tx.user.update({ where: { id: user.id }, data: { deactivatedAt: null }, include: userInclude })
  }, transactionOptions)
  response.json(serializeWithTeams(updated))
})

usersRouter.patch('/:id/permissions', async (request, response) => {
 const permissions = readBody(request)
 if (Object.keys(permissions).some(key => !permissionKeys.includes(key) || typeof permissions[key] !== 'boolean')) throw new HttpError(400, 'Invalid permissions.')
 const updated = await prisma.$transaction(async tx => {
  const user = await findUser(tx, request.params.id)
  if (user.role === 'ADMIN') throw new HttpError(400, 'Admins retain full permissions.')
  const updated = await tx.user.update({ where: { id: user.id }, data: { permissions: { ...user.permissions, ...permissions } }, include: userInclude })
  await recordAudit(tx, request.user, 'user.permissions', 'Updated permissions for ' + user.name + ': ' + JSON.stringify(permissions))
  return updated
 })
 response.json(serializeWithTeams(updated))
})
