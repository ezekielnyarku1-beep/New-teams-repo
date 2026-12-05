import { Router } from 'express'
import { prisma } from '../db.js'
import { isAdmin, isSuperAdmin, requireAdmin } from '../access.js'
import { recordAudit } from '../audit.js'
import { HttpError } from '../errors.js'
import { Role } from '../generated/prisma/enums.ts'
import { serializeUser, teamSelect } from '../serializers.js'
import { isId, readBody, readChoice } from '../validation.js'

export const usersRouter = Router()

usersRouter.use(requireAdmin)

const userInclude = {
  memberships: { include: { team: teamSelect }, orderBy: { team: { name: 'asc' } } },
  accessRole: { select: { id: true, name: true } },
}
const serializeWithTeams = user => ({ ...serializeUser(user), teams: user.memberships.map(membership => membership.team) })
const roleNames = { SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', MEMBER: 'Member' }
const transactionOptions = { maxWait: 10000, timeout: 20000 }

// Locks the admin rows so two admins demoting or deactivating each other at once cannot leave the workspace with none.
async function lockActiveAdmins(tx) {
  return tx.$queryRaw`SELECT id, role::text AS role FROM "User" WHERE role IN ('ADMIN', 'SUPER_ADMIN') AND "deactivatedAt" IS NULL FOR UPDATE`
}

const countSuperAdmins = admins => admins.filter(admin => admin.role === 'SUPER_ADMIN').length
const isAdminRole = role => ['ADMIN', 'SUPER_ADMIN'].includes(role)

// Admins manage members only. Anything touching an admin or super admin needs a super admin.
function requireSuperAdminFor(actor, user, message) {
  if (isAdmin(user) && !isSuperAdmin(actor)) throw new HttpError(403, message)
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
    // Nobody changes their own role; another admin has to do it.
    if (user.id === request.user.id) throw new HttpError(400, 'You can’t change your own role. Ask another admin.')
    if ((isAdminRole(user.role) || isAdminRole(role)) && !isSuperAdmin(request.user)) {
      throw new HttpError(403, 'Only a super admin can make someone an admin or change an admin’s role.')
    }
    if (user.role === 'SUPER_ADMIN' && role !== 'SUPER_ADMIN' && !user.deactivatedAt && countSuperAdmins(admins) <= 1) {
      throw new HttpError(400, 'There must be at least one super admin.')
    }
    if (isAdminRole(user.role) && role === 'MEMBER' && !user.deactivatedAt && admins.length <= 1) {
      throw new HttpError(400, 'There must be at least one admin.')
    }
    if (role !== user.role) await recordAudit(tx, request.user, 'user.role', `Changed ${user.name}’s role to ${roleNames[role]}`)
    // Admins have full access, so a custom role would mean nothing; it is taken off when someone becomes an admin.
    const data = { role, ...(isAdminRole(role) && { accessRoleId: null }) }
    return tx.user.update({ where: { id: user.id }, data, include: userInclude })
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
    requireSuperAdminFor(request.user, user, 'Only a super admin can deactivate an admin.')
    if (user.role === 'SUPER_ADMIN' && countSuperAdmins(admins) <= 1) throw new HttpError(400, 'There must be at least one super admin.')
    if (isAdminRole(user.role) && admins.length <= 1) throw new HttpError(400, 'There must be at least one admin.')
    await tx.teamMember.deleteMany({ where: { userId: user.id } })
    // As when someone leaves a team, their issues are unassigned (and it shows in each issue's history), so work does
    // not sit with someone who can no longer sign in.
    const assigned = await tx.issue.findMany({ where: { assigneeId: user.id }, select: { id: true } })
    if (assigned.length) {
      await tx.issue.updateMany({ where: { id: { in: assigned.map(issue => issue.id) } }, data: { assigneeId: null } })
      await tx.issueActivity.createMany({
        data: assigned.map(issue => ({ issueId: issue.id, actorId: request.user.id, field: 'assignee', fromValue: user.name, toValue: null })),
      })
    }
    await recordAudit(tx, request.user, 'user.deactivated', `Deactivated ${user.name} (${user.email})`)
    return tx.user.update({ where: { id: user.id }, data: { deactivatedAt: new Date() }, include: userInclude })
  }, transactionOptions)
  response.json(serializeWithTeams(updated))
})

usersRouter.post('/:id/reactivate', async (request, response) => {
  const updated = await prisma.$transaction(async tx => {
    const user = await findUser(tx, request.params.id)
    if (!user.deactivatedAt) throw new HttpError(409, `${user.name} is already active.`)
    requireSuperAdminFor(request.user, user, 'Only a super admin can reactivate an admin.')
    await recordAudit(tx, request.user, 'user.reactivated', `Reactivated ${user.name} (${user.email})`)
    return tx.user.update({ where: { id: user.id }, data: { deactivatedAt: null }, include: userInclude })
  }, transactionOptions)
  response.json(serializeWithTeams(updated))
})

// Gives a member one of the custom roles, or takes it away (null). With a role, the role decides which pages they can
// open and what they can do there; without one they have normal member access.
usersRouter.patch('/:id/access-role', async (request, response) => {
  const value = readBody(request).accessRoleId
  if (value !== null && !isId(value)) throw new HttpError(400, 'Role is not valid.')
  const updated = await prisma.$transaction(async tx => {
    const user = await findUser(tx, request.params.id)
    if (isAdminRole(user.role)) throw new HttpError(400, 'Admins always have full access. Make them a member first to give them an access level.')
    const role = value && await tx.accessRole.findUnique({ where: { id: value } })
    if (value && !role) throw new HttpError(404, 'Role not found.')
    if ((user.accessRoleId ?? null) === value) return tx.user.findUnique({ where: { id: user.id }, include: userInclude })
    // Not given a new role here means they had one (an unchanged "none" returned above), so it is named.
    const previous = !role && await tx.accessRole.findUnique({ where: { id: user.accessRoleId }, select: { name: true } })
    await recordAudit(tx, request.user, 'user.access-role', role
      ? `Gave ${user.name} the access level ${role.name}`
      : `Took the access level ${previous.name} away from ${user.name}`)
    return tx.user.update({ where: { id: user.id }, data: { accessRoleId: value }, include: userInclude })
  }, transactionOptions)
  response.json(serializeWithTeams(updated))
})
