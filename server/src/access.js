import { prisma } from './db.js'
import { HttpError } from './errors.js'
import { can, permissionsOfRole } from './permissions.js'

// Teams decide what someone sees: the teams they belong to, or every team if they can manage teams. Archived teams are
// hidden from everyone; Settings lists them separately so they can be restored.
export const seesEveryTeam = user => can(user, 'teams.manage')

export function visibleTeamsWhere(user) {
  return seesEveryTeam(user) ? { archivedAt: null } : { archivedAt: null, members: { some: { userId: user.id } } }
}

// Runs after sign-in: a deactivated person keeps their history but can no longer use the app.
export function rejectDeactivated(request, response, next) {
  if (request.user.deactivatedAt) throw new HttpError(403, 'Your account has been deactivated. Ask an admin to restore it.')
  next()
}

// Runs after sign-in: works out once what the person's role allows, so every check can use it. Sign-in normally reads
// the role already.
export async function loadRole(request, response, next) {
  const role = request.user.role ?? await prisma.role.findUnique({ where: { id: request.user.roleId } })
  request.user.role = role
  request.user.permissions = permissionsOfRole(role)
  next()
}

// Issues this person may see: those in their visible teams.
export const visibleIssuesWhere = user => ({ team: visibleTeamsWhere(user) })

// Projects this person may see, by the same rule.
export const visibleProjectsWhere = user => ({ team: visibleTeamsWhere(user) })

export async function findVisibleTeam(user, key) {
  const team = await prisma.team.findFirst({ where: { key, ...visibleTeamsWhere(user) } })
  if (!team) throw new HttpError(404, 'Team not found.')
  return team
}

const identifierPattern = /^([A-Z][A-Z0-9]{1,9})-(\d{1,9})$/

export const teamKeyOf = identifier => identifierPattern.exec(identifier)?.[1] ?? null

export async function findVisibleIssue(user, identifier, include) {
  const match = identifierPattern.exec(identifier)
  const visible = visibleIssuesWhere(user)
  const issue = match && await prisma.issue.findFirst({
    where: { ...visible, number: Number(match[2]), team: { ...visible.team, key: match[1] } },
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
      AND (${seesEveryTeam(user)} OR EXISTS (SELECT 1 FROM "TeamMember" m WHERE m."teamId" = t.id AND m."userId" = ${user.id}))
    FOR UPDATE OF i`
  if (!rows?.length) throw new HttpError(404, 'Issue not found.')
  return rows[0].id
}
