import { useEffect, useRef } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from './api.js'
import { queryClient } from './queryClient.js'
import { can } from './permissions.js'
import { useShell } from './shellContext.js'

const teamQuery = key => ({ queryKey: ['team', key], queryFn: () => api.getTeam(key) })
const projectsQuery = (filters = {}) => ({ queryKey: ['projects', filters], queryFn: () => api.getProjects(filters) })
const issuesQuery = (filters = {}) => ({ queryKey: ['issues', filters], queryFn: () => api.getIssues(filters) })
const issueQuery = identifier => ({ queryKey: ['issue', identifier], queryFn: () => api.getIssue(identifier) })
const labelsQuery = { queryKey: ['labels'], queryFn: api.getLabels }

function issueFromLists(identifier) {
  for (const [, issues] of queryClient.getQueriesData({ queryKey: ['issues'] })) {
    const found = issues?.find(issue => issue.identifier === identifier)
    if (found) return found
  }
  return undefined
}

// The full issue, from the cache when it is there (for menus that need more than a list shows). A cached copy is
// returned as is (an open useIssue refreshes it), so a failed refresh never closes a menu already showing it.
export const fetchIssue = identifier => queryClient.ensureQueryData(issueQuery(identifier))

export function prefetchIssue(identifier) {
  const teamKey = identifier.split('-')[0]
  for (const query of [issueQuery(identifier), teamQuery(teamKey), projectsQuery({ team: teamKey }), labelsQuery]) {
    queryClient.prefetchQuery(query)
  }
}

const pagePrefetches = {
  '/my-issues': () => [issuesQuery({ assignee: 'me' })],
  '/projects': () => [projectsQuery()],
  '/overview': () => [issuesQuery({ assignee: 'me' }), projectsQuery()],
}

export function prefetchPage(path) {
  const teamKey = /^\/team\/([^/]+)$/.exec(path)?.[1]
  const queries = teamKey ? [teamQuery(teamKey), issuesQuery({ team: teamKey })] : pagePrefetches[path]?.() ?? []
  for (const query of queries) queryClient.prefetchQuery(query)
}

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: api.getMe })
// Whether the signed-in person's role grants this permission (see lib/permissions.js).
export const useCan = permission => can(useMe().data, permission)

// Assignments, @mentions, comments and status changes on the person's issues. Checked every 30 seconds: quick enough
// for a mention, without much load.
export const useNotifications = (enabled = true) =>
  useQuery({ queryKey: ['notifications'], queryFn: api.getNotifications, enabled, refetchInterval: 30000 })

// Marks one notification read or unread ({ id, read }), or all of them read (no argument). The bell updates at once.
export function useMarkNotifications() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: change => (change ? api.markNotification(change.id, change.read) : api.markAllNotificationsRead()),
    onMutate: async change => {
      await client.cancelQueries({ queryKey: ['notifications'] })
      const previous = client.getQueryData(['notifications'])
      if (previous) {
        const notifications = previous.notifications.map(item =>
          !change || item.id === change.id ? { ...item, read: change ? change.read : true } : item)
        // The server counts all unread ones, not only the 50 shown, so adjust its count rather than recount the list.
        const target = change && previous.notifications.find(item => item.id === change.id)
        const delta = target && target.read !== change.read ? (change.read ? -1 : 1) : 0
        const unreadCount = change ? Math.max(0, previous.unreadCount + delta) : 0
        client.setQueryData(['notifications'], { notifications, unreadCount })
      }
      return { previous }
    },
    onError: (error, change, context) => { if (context?.previous) client.setQueryData(['notifications'], context.previous) },
    onSettled: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  })
}
// `enabled` is false for someone whose role shows no teams, so nothing asks the server for what it would refuse.
export const useTeams = (enabled = true) => useQuery({ queryKey: ['teams'], queryFn: api.getTeams, enabled })
export const useTeam = key => useQuery(teamQuery(key))
export const useCycles = (key, enabled = true) => useQuery({ queryKey: ['cycles', key], queryFn: () => api.getCycles(key), enabled })
export const usePerson = (id, since) => useQuery({ queryKey: ['person', id, since], queryFn: () => api.getPerson(id, since), enabled: Boolean(id), refetchInterval: 60000 })
export const useMomentum = today => useQuery({ queryKey: ['momentum', today], queryFn: () => api.getMomentum(today), refetchInterval: 60000 })

// Keeps activity pages live: asks the server every few seconds when anything last happened, and reloads people's
// activity and momentum as soon as that moves. Only runs while the tab is visible.
const liveCheckMs = 5000
export function useLiveActivity() {
  const client = useQueryClient()
  const latest = useQuery({ queryKey: ['activity-latest'], queryFn: api.getLatestActivity, refetchInterval: liveCheckMs, staleTime: 0 })
  const at = latest.data?.at
  const seen = useRef(at)
  useEffect(() => {
    if (at === undefined) return
    if (seen.current !== undefined && seen.current !== at) {
      client.invalidateQueries({ queryKey: ['person'] })
      client.invalidateQueries({ queryKey: ['momentum'] })
    }
    seen.current = at
  }, [at, client])
}
export const useProjects = filters => useQuery(projectsQuery(filters))
export const useProject = id => useQuery({ queryKey: ['project', id], queryFn: () => api.getProject(id) })
export const useIssues = filters => useQuery(issuesQuery(filters))
// Up to 20 issues matching the text, searched on the server, so the search menu never downloads every issue.
export const useIssueSearch = text => useQuery({ ...issuesQuery({ search: text }), enabled: Boolean(text), placeholderData: keepPreviousData })
export const useIssue = (identifier, options) => useQuery({ ...issueQuery(identifier), placeholderData: () => issueFromLists(identifier), ...options })
export const useLabels = () => useQuery(labelsQuery)
export const useUsers = () => useQuery({ queryKey: ['users'], queryFn: api.getUsers })
export const useWorkspace = () => useQuery({ queryKey: ['workspace'], queryFn: api.getWorkspace })

// Only team members can be assigned, but people who manage teams open every team without being in it. Assigning
// themselves joins the team, so they are always offered as an assignee.
export function assignablePeople(members, me) {
  if (!members || !me || !can(me, 'teams.manage') || members.some(member => member.id === me.id)) return members ?? []
  return [...members, { id: me.id, name: me.name }].sort((a, b) => a.name.localeCompare(b.name))
}

export function useAssignable(teamKey) {
  const team = useTeam(teamKey)
  const me = useMe().data
  return { team, people: assignablePeople(team.data?.members, me) }
}

function useSaving(mutationFn, keysToRefresh) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () => Promise.all(keysToRefresh.map(key => client.invalidateQueries({ queryKey: [key] }))),
  })
}

// A name shows up across the app (assignees, members, history), so everything that lists people is refreshed.
export const useUpdateMyName = () => useSaving(api.updateMyName, ['me', 'users', ...workDataKeys, 'audit'])
export const useUpdateWorkspace =() => useSaving(api.updateWorkspace, ['workspace', 'audit'])
export const useUpdateUserRole = () => useSaving(({ id, roleId }) => api.updateUserRole(id, roleId), ['users', 'roles', 'me', 'audit'])
export const useCreateTeam = () => useSaving(api.createTeam, ['teams', 'users'])
export const useUpdateTeam = () => useSaving(({ key, fields }) => api.updateTeam(key, fields), ['teams', 'team', 'cycles', 'issues', 'issue'])
export const useAddTeamMember = () => useSaving(({ key, userId }) => api.addTeamMember(key, userId), ['team', 'teams', 'users'])
export const useRemoveTeamMember = () => useSaving(({ key, userId }) => api.removeTeamMember(key, userId), ['team', 'teams', 'users'])
export const useCreateLabel = () => useSaving(api.createLabel, ['labels'])
export const useUpdateLabel = () => useSaving(({ id, fields }) => api.updateLabel(id, fields), ['labels', 'issues', 'issue'])
export const useSaveProject = () => useSaving(
  ({ id, fields }) => (id ? api.updateProject(id, fields) : api.createProject(fields)),
  ['projects', 'project'],
)

const workDataKeys = ['issues', 'issue', 'projects', 'project', 'teams', 'team', 'cycles', 'person', 'momentum']
const fieldsShownRightAway = ['status', 'priority', 'type', 'progress', 'title', 'description', 'dueDate']

function useRefreshWorkData() {
  const client = useQueryClient()
  return () => Promise.all(workDataKeys.map(key => client.invalidateQueries({ queryKey: [key] })))
}

export function useUpdateIssue() {
  const client = useQueryClient()
  const refresh = useRefreshWorkData()
  const shell = useShell()
  return useMutation({
    mutationFn: ({ identifier, changes }) => api.updateIssue(identifier, changes),
    onMutate: async ({ identifier, changes }) => {
      // Celebrated only once the server has saved it (see onSuccess), never for a change that then fails.
      const before = changes.status === 'DONE' && (client.getQueryData(['issue', identifier])
        ?? client.getQueriesData({ queryKey: ['issues'] }).flatMap(([, issues]) => issues ?? []).find(issue => issue.identifier === identifier))
      const celebrate = changes.status === 'DONE' && before?.status !== 'DONE'
      const teamKey = identifier.split('-')[0]
      const labels = client.getQueryData(['labels'])
      const members = client.getQueryData(['team', teamKey])?.members
        && assignablePeople(client.getQueryData(['team', teamKey]).members, client.getQueryData(['me']))
      const projects = client.getQueryData(['projects', { team: teamKey }])
      const shown = {
        ...Object.fromEntries(Object.entries(changes).filter(([field]) => fieldsShownRightAway.includes(field))),
        ...(changes.labelIds && labels && { labels: labels.filter(label => changes.labelIds.includes(label.id)) }),
        ...('assigneeId' in changes && members && { assignee: members.find(member => member.id === changes.assigneeId) ?? null }),
        ...('projectId' in changes && projects && { project: projects.find(project => project.id === changes.projectId) ?? null }),
      }
      await Promise.all([client.cancelQueries({ queryKey: ['issues'] }), client.cancelQueries({ queryKey: ['issue', identifier] })])
      client.setQueriesData({ queryKey: ['issues'] }, issues =>
        issues?.map(issue => (issue.identifier === identifier ? { ...issue, ...shown } : issue)))
      client.setQueryData(['issue', identifier], issue => issue && { ...issue, ...shown })
      return { celebrate }
    },
    onSuccess: (issue, { identifier }, context) => {
      if (context?.celebrate) shell?.showToast(`Nice! ${identifier} is done ✓`)
    },
    onSettled: refresh,
  })
}

export function useDeleteIssue() {
  const refresh = useRefreshWorkData()
  return useMutation({ mutationFn: api.deleteIssue, onSettled: refresh })
}

export function useCreateIssue() {
  const refresh = useRefreshWorkData()
  // Not awaited: the form closes as soon as the issue is saved, and lists catch up in the background.
  return useMutation({ mutationFn: api.createIssue, onSettled: () => { refresh() } })
}

export function useAddComment(identifier) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: body => api.addComment(identifier, body),
    onSuccess: () => client.invalidateQueries({ queryKey: ['issue', identifier] }),
  })
}

// Links and files on an issue. Each change reloads the issue, which also brings its new history entry.
export function useIssueFiles(identifier) {
  const client = useQueryClient()
  const reload = () => client.invalidateQueries({ queryKey: ['issue', identifier] })
  return {
    addLink: useMutation({ mutationFn: link => api.addLink(identifier, link), onSuccess: reload }),
    removeLink: useMutation({ mutationFn: linkId => api.removeLink(identifier, linkId), onSettled: reload }),
    upload: useMutation({ mutationFn: file => api.uploadAttachment(identifier, file), onSuccess: reload }),
    removeAttachment: useMutation({ mutationFn: attachmentId => api.removeAttachment(identifier, attachmentId), onSettled: reload }),
    download: useMutation({ mutationFn: attachment => api.downloadAttachment(identifier, attachment) }),
  }
}

// Admin controls in Settings. Each refreshes the lists it changes and the audit log.
export const useArchived = () => useQuery({ queryKey: ['archived'], queryFn: api.getArchived })
export const useAuditLog = () => useQuery({ queryKey: ['audit'], queryFn: api.getAuditLog, staleTime: 0 })
export const useDeleteLabel = () => useSaving(api.deleteLabel, ['labels', 'issues', 'issue', 'audit'])
export const useSetTeamArchived = () => useSaving(
  ({ key, archived }) => (archived ? api.archiveTeam(key) : api.restoreTeam(key)),
  [...workDataKeys, 'archived', 'audit'],
)
export const useSetProjectArchived = () => useSaving(
  ({ id, archived }) => (archived ? api.archiveProject(id) : api.restoreProject(id)),
  ['projects', 'project', 'archived', 'audit'],
)
export const useSetUserActive = () => useSaving(
  ({ id, active }) => (active ? api.reactivateUser(id) : api.deactivateUser(id)),
  ['users', 'team', 'teams', 'momentum', 'audit'],
)

export function useCommentActions(identifier) {
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: ['issue', identifier] })
  return {
    edit: useMutation({ mutationFn: ({ id, body }) => api.editComment(identifier, id, body), onSettled: refresh }),
    remove: useMutation({ mutationFn: id => api.deleteComment(identifier, id), onSettled: () => Promise.all([refresh(), client.invalidateQueries({ queryKey: ['audit'] })]) }),
  }
}

// Roles. A role decides what its people can do, so changing one refreshes people and their work.
export const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: api.getRoles })
export const useSaveRole = () => useSaving(
  ({ id, fields }) => (id ? api.updateRole(id, fields) : api.createRole(fields)),
  ['roles', 'users', 'me', 'audit', ...workDataKeys],
)
export const useDeleteRole = () => useSaving(api.deleteRole, ['roles', 'audit'])
