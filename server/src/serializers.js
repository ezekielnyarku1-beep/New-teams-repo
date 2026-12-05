export const toDateString = date => (date ? date.toISOString().slice(0, 10) : null)

export const personSelect = { select: { id: true, name: true } }
export const teamSelect = { select: { id: true, key: true, name: true } }
const cycleSelect = { select: { id: true, number: true, startDate: true, endDate: true } }

export const serializeCycleRef = cycle => cycle && ({
  id: cycle.id,
  number: cycle.number,
  startDate: toDateString(cycle.startDate),
  endDate: toDateString(cycle.endDate),
})

export const creationActivity = { where: { field: null }, orderBy: { createdAt: 'asc' }, take: 1, select: { actorId: true, field: true } }

const issueRefSelect = {
  id: true,
  number: true,
  title: true,
  status: true,
  priority: true,
  assignee: personSelect,
  team: { select: { key: true } },
  // Read so a member limited to certain projects is not shown a parent or sub-issue outside them; never sent.
  projectId: true,
  // How many sub-issues it has, so a tree can offer to open the next level.
  _count: { select: { children: true } },
}
const serializeIssueRef = issue => ({
  id: issue.id,
  identifier: `${issue.team.key}-${issue.number}`,
  title: issue.title,
  status: issue.status,
  priority: issue.priority,
  assignee: issue.assignee ?? null,
  subIssueCount: issue._count?.children ?? 0,
})

export const issueInclude = {
  team: teamSelect,
  assignee: personSelect,
  project: { select: { id: true, name: true } },
  cycle: cycleSelect,
  activities: creationActivity,
  labels: { select: { id: true, name: true, color: true }, orderBy: { name: 'asc' } },
  parent: { select: issueRefSelect },
  children: { select: { status: true, projectId: true } },
}

export const linkSelect = { id: true, url: true, title: true, createdAt: true, createdBy: personSelect }
// Everything about a file except its contents, which are only sent when someone downloads it.
export const attachmentSelect = { id: true, name: true, contentType: true, size: true, createdAt: true, uploadedBy: personSelect }

export const issueDetailInclude = {
  ...issueInclude,
  children: { select: issueRefSelect, orderBy: { number: 'asc' } },
  comments: { where: { deletedAt: null }, include: { author: personSelect }, orderBy: { createdAt: 'asc' } },
  activities: { include: { actor: personSelect }, orderBy: { createdAt: 'asc' } },
  links: { select: linkSelect, orderBy: { createdAt: 'asc' } },
  attachments: { select: attachmentSelect, orderBy: { createdAt: 'asc' } },
}

// `accessRole` is the member's custom role, when they have one and it was read with the user.
export function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    accessRole: user.accessRole ? { id: user.accessRole.id, name: user.accessRole.name } : null,
    deactivatedAt: user.deactivatedAt ?? null,
  }
}

export function serializeIssue(issue) {
  return {
    id: issue.id,
    identifier: `${issue.team.key}-${issue.number}`,
    number: issue.number,
    title: issue.title,
    description: issue.description,
    status: issue.status,
    priority: issue.priority,
    type: issue.type,
    dueDate: toDateString(issue.dueDate),
    progress: issue.progress ?? null,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
    team: issue.team,
    assignee: issue.assignee,
    project: issue.project,
    cycle: serializeCycleRef(issue.cycle),
    creatorId: issue.activities.find(activity => activity.field === null)?.actorId ?? null,
    labels: issue.labels,
    parent: issue.parent ? serializeIssueRef(issue.parent) : null,
    subIssues: countSubIssues(issue.children),
  }
}

// "3 of 5 done" for an issue's non-canceled sub-issues.
function countSubIssues(children = []) {
  const active = children.filter(child => child.status !== 'CANCELED')
  return children.length ? { total: active.length, done: active.filter(child => child.status === 'DONE').length } : null
}

export function serializeIssueDetail(issue) {
  return {
    ...serializeIssue(issue),
    comments: issue.comments.map(serializeComment),
    children: issue.children.map(serializeIssueRef),
    links: issue.links,
    attachments: issue.attachments,
    activity: issue.activities.map(activity => ({
      id: activity.id,
      field: activity.field,
      fromValue: activity.fromValue,
      toValue: activity.toValue,
      createdAt: activity.createdAt,
      actor: activity.actor,
    })),
  }
}

export function serializeComment(comment) {
  // Edited when it changed more than a second after it was written (createdAt and updatedAt differ slightly on create).
  const edited = comment.updatedAt && comment.updatedAt - comment.createdAt > 1000
  return { id: comment.id, body: comment.body, createdAt: comment.createdAt, edited: Boolean(edited), author: comment.author }
}

export function serializeProject(project, progress) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    startDate: toDateString(project.startDate),
    targetDate: toDateString(project.targetDate),
    team: project.team,
    owner: project.owner,
    archivedAt: project.archivedAt ?? null,
    progress,
  }
}
