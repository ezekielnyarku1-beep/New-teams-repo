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

// Runs after sign-in: reads the member's custom role, if they have one, so every check below can use it.
// Admins always have full access, so a role is never loaded for them.
export async function loadAccessRole(request, response, next) {
  const { accessRoleId } = request.user
  request.user.accessRole = accessRoleId && !isAdmin(request.user)
    ? await prisma.accessRole.findUnique({ where: { id: accessRoleId }, include: { projects: { select: { id: true } } } })
    : null
  next()
}

// Null when this person sees every project in their teams. Otherwise the only projects whose issues they may see:
// their custom role limits them to these.
export function limitedProjectIds(user) {
  const role = !isAdmin(user) && user.accessRole
  return role && !role.allProjects ? role.projects.map(project => project.id) : null
}

// Issues this person may see: in their visible teams, and in their role's projects when the role limits them.
export function visibleIssuesWhere(user) {
  const projectIds = limitedProjectIds(user)
  return { team: visibleTeamsWhere(user), ...(projectIds && { projectId: { in: projectIds } }) }
}

// Projects this person may see, by the same rules as issues.
export function visibleProjectsWhere(user) {
  const projectIds = limitedProjectIds(user)
  return { team: visibleTeamsWhere(user), ...(projectIds && { id: { in: projectIds } }) }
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
  const projectIds = limitedProjectIds(user)
  const rows = match && await tx.$queryRaw`
    SELECT i.id FROM "Issue" i JOIN "Team" t ON t.id = i."teamId"
    WHERE t.key = ${match[1]} AND i.number = ${Number(match[2])} AND t."archivedAt" IS NULL
      AND (${isAdmin(user)} OR EXISTS (SELECT 1 FROM "TeamMember" m WHERE m."teamId" = t.id AND m."userId" = ${user.id}))
      AND (${projectIds === null} OR i."projectId" = ANY(${projectIds ?? []}::text[]))
    FOR UPDATE OF i`
  if (!rows?.length) throw new HttpError(404, 'Issue not found.')
  return rows[0].id
}
