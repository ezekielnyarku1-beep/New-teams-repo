import { prisma } from './db.js'
import { HttpError } from './errors.js'

export function isAdmin(user) {
  return ['ADMIN', 'SUPER_ADMIN'].includes(user.role)
}

export function requireAdmin(request, response, next) {
  if (!isAdmin(request.user)) throw new HttpError(403, 'Only admins can do this.')
  next()
}

// Super admins sit above admins: they alone manage who is an admin and change workspace-wide settings.
export function isSuperAdmin(user) {
  return user.role === 'SUPER_ADMIN'
}

export function requireSuperAdmin(request, response, next) {
  if (!isSuperAdmin(request.user)) throw new HttpError(403, 'Only a super admin can do this.')
  next()
}

// Archived teams are hidden from everyone, admins included; Settings lists them separately so they can be restored.
export function visibleTeamsWhere(user) {
  return isAdmin(user) ? { archivedAt: null } : { archivedAt: null, members: { some: { userId: user.id } } }
}

// Runs after sign-in: a deactivated person keeps their history but can no longer use the app.
export function rejectDeactivated(request, response, next) {
  if (request.user.deactivatedAt) throw new HttpError(403, 'Your account has been deactivated. Ask an admin to restore it.')
  next()
}

export async function findVisibleTeam(user, key) {
  const team = await prisma.team.findFirst({ where: { key, ...visibleTeamsWhere(user) } })
  if (!team) throw new HttpError(404, 'Team not found.')
  return team
}

const identifierPattern = /^([A-Z][A-Z0-9]{1,9})-(\d{1,9})$/

export const teamKeyOf = identifier => identifierPattern.exec(identifier)?.[1] ?? null

export async function findVisibleIssue(user, identifier, include) {
  const match = identifierPattern.exec(identifier)
  const issue = match && await prisma.issue.findFirst({
    where: { number: Number(match[2]), team: { key: match[1], ...visibleTeamsWhere(user) } },
    include,
  })
  if (!issue) throw new HttpError(404, 'Issue not found.')
  return issue
}

// Inside a transaction: finds an issue this person may see (same rules as findVisibleIssue) and locks it until the
// transaction ends, in one round trip. Returns its id, or throws 404.
export async function lockVisibleIssue(tx, user, identifier) {
  const match = identifierPattern.exec(identifier)
  const rows = match && await tx.$queryRaw`
    SELECT i.id FROM "Issue" i JOIN "Team" t ON t.id = i."teamId"
    WHERE t.key = ${match[1]} AND i.number = ${Number(match[2])} AND t."archivedAt" IS NULL
      AND (${isAdmin(user)} OR EXISTS (SELECT 1 FROM "TeamMember" m WHERE m."teamId" = t.id AND m."userId" = ${user.id}))
    FOR UPDATE OF i`
  if (!rows?.length) throw new HttpError(404, 'Issue not found.')
  return rows[0].id
}

// The keys of every team this person can see, for hiding issue IDs from other teams that turn up in history.
export async function visibleTeamKeys(user) {
  const teams = await prisma.team.findMany({ where: visibleTeamsWhere(user), select: { key: true } })
  return new Set(teams.map(team => team.key))
}

export const hiddenIssueText = 'an issue in another team'

// "Blocked by" history names the other issue, which may be in a team this viewer cannot see. Those IDs are replaced.
export function hideUnseenIssueKeys(entry, visibleKeys) {
  if (entry.field !== 'blockedBy') return entry
  const hide = value => (value && !visibleKeys.has(teamKeyOf(value)) ? hiddenIssueText : value)
  return { ...entry, fromValue: hide(entry.fromValue), toValue: hide(entry.toValue) }
}
