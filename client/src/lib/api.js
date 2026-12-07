import { forgetAccessToken, getAccessToken } from './auth.js'

const apiUrl = import.meta.env.VITE_API_URL

function failure(message, status) {
  const error = new Error(message)
  error.status = status
  return error
}

async function request(method, path, body) {
  if (!apiUrl) {
    throw new Error('VITE_API_URL is not set. Copy client/.env.example to client/.env and restart the client.')
  }

  let response
  try {
    const token = await getAccessToken()
    if (!token) throw failure('Sign in to continue.', 401)
    response = await fetch(`${apiUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (error.status) throw error
    throw new Error("Can't reach the server. Check that it is running, then try again.", { cause: error })
  }

  const data = await response.json().catch(() => null)
  if (response.status === 401) forgetAccessToken()
  if (!response.ok) {
    throw failure(data?.error ?? `The server answered with an error (${response.status}). Try again.`, response.status)
  }
  return data
}

// For requests that send or receive a file instead of JSON. Errors read the same as request()'s.
async function fileRequest(method, path, { body, headers } = {}) {
  if (!apiUrl) throw new Error('VITE_API_URL is not set. Copy client/.env.example to client/.env and restart the client.')
  const token = await getAccessToken()
  if (!token) throw failure('Sign in to continue.', 401)
  let response
  try {
    response = await fetch(`${apiUrl}${path}`, { method, body, headers: { Authorization: `Bearer ${token}`, ...headers } })
  } catch (error) {
    throw new Error("Can't reach the server. Check that it is running, then try again.", { cause: error })
  }
  if (response.status === 401) forgetAccessToken()
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    const tooBig = response.status === 413 && 'The file is too large. Files can be at most 4 MB.'
    throw failure(data?.error && !tooBig ? data.error : tooBig || `The server answered with an error (${response.status}). Try again.`, response.status)
  }
  return response
}

export const maxAttachmentBytes = 4 * 1024 * 1024

// Always sent as application/octet-stream, so the server's JSON reader never touches the file; the real type and the
// name travel in headers.
export async function uploadAttachment(identifier, file) {
  if (file.size > maxAttachmentBytes) throw failure('The file is too large. Files can be at most 4 MB.', 413)
  const response = await fileRequest('POST', `/api/issues/${encodeURIComponent(identifier)}/attachments`, {
    body: file,
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-File-Name': encodeURIComponent(file.name),
      'X-File-Type': file.type || 'application/octet-stream',
    },
  })
  return response.json()
}

// Downloads go through fetch so the sign-in token is sent, then the browser saves the file under its own name.
export async function downloadAttachment(identifier, attachment) {
  const response = await fileRequest('GET', `/api/issues/${encodeURIComponent(identifier)}/attachments/${encodeURIComponent(attachment.id)}`)
  const url = URL.createObjectURL(await response.blob())
  const link = Object.assign(document.createElement('a'), { href: url, download: attachment.name })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

function toQueryString(filters) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value))
  return params.size ? `?${params}` : ''
}

const encode = encodeURIComponent

export const getMe = () => request('GET', '/api/me')
export const updateMyName = name => request('PATCH', '/api/me', { name })
export const getNotifications = () => request('GET', '/api/notifications')
export const markNotification = (id, read) => request('PATCH', `/api/notifications/${encode(id)}`, { read })
export const markAllNotificationsRead = () => request('POST', '/api/notifications/read-all')
export const getTeams = () => request('GET', '/api/teams')
export const getTeam = key => request('GET', `/api/teams/${encode(key)}`)
export const getPerson = (id, since) => request('GET', `/api/people/${encode(id)}${since ? `?since=${encode(since)}` : ''}`)
export const getMomentum = today => request('GET', `/api/activity/momentum?today=${encode(today)}`)
export const getLatestActivity = () => request('GET', '/api/activity/latest')
export const getCycles = key => request('GET', `/api/teams/${encode(key)}/cycles`)
export const getProjects = filters => request('GET', `/api/projects${toQueryString(filters)}`)
export const getProject = id => request('GET', `/api/projects/${encode(id)}`)
export const getIssues = filters => request('GET', `/api/issues${toQueryString(filters)}`)
export const getIssue = identifier => request('GET', `/api/issues/${encode(identifier)}`)
export const createIssue = fields => request('POST', '/api/issues', fields)
export const updateIssue = (identifier, changes) => request('PATCH', `/api/issues/${encode(identifier)}`, changes)
export const deleteIssue = identifier => request('DELETE', `/api/issues/${encode(identifier)}`)
export const addComment = (identifier, body) => request('POST', `/api/issues/${encode(identifier)}/comments`, { body })
export const getLabels = () => request('GET', '/api/labels')
export const createLabel = fields => request('POST', '/api/labels', fields)
export const updateLabel = (id, fields) => request('PATCH', `/api/labels/${encode(id)}`, fields)
export const createProject = fields => request('POST', '/api/projects', fields)
export const updateProject = (id, fields) => request('PATCH', `/api/projects/${encode(id)}`, fields)
export const createTeam = fields => request('POST', '/api/teams', fields)
export const updateTeam = (key, fields) => request('PATCH', `/api/teams/${encode(key)}`, fields)
export const addTeamMember = (key, userId) => request('POST', `/api/teams/${encode(key)}/members`, { userId })
export const removeTeamMember = (key, userId) => request('DELETE', `/api/teams/${encode(key)}/members/${encode(userId)}`)
export const getUsers = () => request('GET', '/api/users')
export const updateUserRole = (id, roleId) => request('PATCH', `/api/users/${encode(id)}`, { roleId })
export const getWorkspace = () => request('GET', '/api/workspace')
export const updateWorkspace = name => request('PATCH', '/api/workspace', { name })
export const editComment = (identifier, commentId, body) => request('PATCH', `/api/issues/${encode(identifier)}/comments/${encode(commentId)}`, { body })
export const deleteComment = (identifier, commentId) => request('DELETE', `/api/issues/${encode(identifier)}/comments/${encode(commentId)}`)
export const deleteLabel = id => request('DELETE', `/api/labels/${encode(id)}`)
export const archiveTeam = key => request('POST', `/api/teams/${encode(key)}/archive`)
export const restoreTeam = key => request('POST', `/api/teams/${encode(key)}/restore`)
export const archiveProject = id => request('POST', `/api/projects/${encode(id)}/archive`)
export const restoreProject = id => request('POST', `/api/projects/${encode(id)}/restore`)
export const deactivateUser = id => request('POST', `/api/users/${encode(id)}/deactivate`)
export const reactivateUser = id => request('POST', `/api/users/${encode(id)}/reactivate`)
export const getArchived = () => request('GET', '/api/admin/archived')
export const getAuditLog = () => request('GET', '/api/admin/audit')

export const getRoles = () => request('GET', '/api/roles')
export const createRole = fields => request('POST', '/api/roles', fields)
export const updateRole = (id, fields) => request('PATCH', `/api/roles/${encode(id)}`, fields)
export const deleteRole = id => request('DELETE', `/api/roles/${encode(id)}`)
export const addLink = (identifier, link) => request('POST', `/api/issues/${encode(identifier)}/links`, link)
export const removeLink = (identifier, linkId) => request('DELETE', `/api/issues/${encode(identifier)}/links/${encode(linkId)}`)
export const removeAttachment = (identifier, attachmentId) => request('DELETE', `/api/issues/${encode(identifier)}/attachments/${encode(attachmentId)}`)
