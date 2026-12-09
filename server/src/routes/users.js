import { Router } from 'express'
import { prisma } from '../db.js'
import { recordAudit } from '../audit.js'
import { HttpError } from '../errors.js'
import { canGrant, ownerRoleId, permissionsOfRole, requirePermission } from '../permissions.js'
import { serializeUser, teamSelect } from '../serializers.js'
import { isId, readBody } from '../validation.js'

export const usersRouter = Router()

// The list is read by Settings → Users, and by the screens that pick people for teams and roles. Changes need
// members.manage.
usersRouter.get('/', requirePermission('members.manage', 'teams.manage', 'roles.manage'), async (request, response) => {
  const users = await prisma.user.findMany({ include: userInclude, orderBy: { name: 'asc' } })
  response.json(users.map(serializeWithTeams))
})

usersRouter.use(requirePermission('members.manage'))

const userInclude = {
  memberships: { include: { team: teamSelect }, orderBy: { team: { name: 'asc' } } },
  role: true,
}
const serializeWithTeams = user => ({ ...serializeUser(user), teams: user.memberships.map(membership => membership.team) })
const transactionOptions = { maxWait: 10000, timeout: 20000 }

// Locks the active owners so two people demoting or deactivating each other at once can't leave the workspace with none.
async function lockActiveOwners(tx) {
  return tx.$queryRaw`SELECT id FROM "User" WHERE "roleId" = ${ownerRoleId} AND "deactivatedAt" IS NULL FOR UPDATE`
}

async function findUser(tx, id) {
  const user = isId(id) && await tx.user.findUnique({ where: { id }, include: { role: true } })
  if (!user) throw new HttpError(404, 'User not found.')
  return user
}

// Nobody can manage someone who can do more than they can, which keeps admins away from owners.
function requireNoMorePowerful(actor, user, doing) {
  if (!canGrant(actor, permissionsOfRole(user.role))) {
    throw new HttpError(403, `You can’t ${doing} ${user.name}: their role can do things yours can’t.`)
  }
}

function requireAnotherOwner(user, owners, message) {
  if (user.roleId === ownerRoleId && !user.deactivatedAt && owners.length <= 1) throw new HttpError(400, message)
}

// Gives someone a role. Each person has exactly one.
usersRouter.patch('/:id', async (request, response) => {
  const { roleId } = readBody(request)
  if (typeof roleId !== 'string' || !roleId || roleId.length > 60) throw new HttpError(400, 'Choose a role.')
  const updated = await prisma.$transaction(async tx => {
    const owners = await lockActiveOwners(tx)
    const user = await findUser(tx, request.params.id)
    const role = await tx.role.findUnique({ where: { id: roleId } })
    if (!role) throw new HttpError(404, 'Role not found.')
    if (user.roleId === role.id) return tx.user.findUnique({ where: { id: user.id }, include: userInclude })
    // Changing your own role could lock you out; someone else has to do it.
    if (user.id === request.user.id) throw new HttpError(400, 'You can’t change your own role. Ask someone else who manages people.')
    requireNoMorePowerful(request.user, user, 'change the role of')
    if (!canGrant(request.user, permissionsOfRole(role))) {
      throw new HttpError(403, `You can’t give the role ${role.name}: it can do things yours can’t.`)
    }
    requireAnotherOwner(user, owners, 'There must be at least one super admin. Make someone else a super admin first.')
    await recordAudit(tx, request.user, 'user.role', `Changed ${user.name}’s role from ${user.role.name} to ${role.name}`)
    return tx.user.update({ where: { id: user.id }, data: { roleId: role.id }, include: userInclude })
  }, transactionOptions)
  response.json(serializeWithTeams(updated))
})

// Deactivating removes someone from every team and stops them signing in. Their issues, comments and history stay.
usersRouter.post('/:id/deactivate', async (request, response) => {
  const updated = await prisma.$transaction(async tx => {
    const owners = await lockActiveOwners(tx)
    const user = await findUser(tx, request.params.id)
    if (user.id === request.user.id) throw new HttpError(400, 'You can’t deactivate your own account.')
    if (user.deactivatedAt) throw new HttpError(409, `${user.name} is already deactivated.`)
    requireNoMorePowerful(request.user, user, 'deactivate')
    requireAnotherOwner(user, owners, 'There must be at least one super admin.')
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
    requireNoMorePowerful(request.user, user, 'reactivate')
    await recordAudit(tx, request.user, 'user.reactivated', `Reactivated ${user.name} (${user.email})`)
    return tx.user.update({ where: { id: user.id }, data: { deactivatedAt: null }, include: userInclude })
  }, transactionOptions)
  response.json(serializeWithTeams(updated))
})
