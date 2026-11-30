import { HttpError } from './errors.js'
export const permissionKeys = ['activity', 'inbox', 'create', 'edit', 'assign', 'delete']
export const allowed = (user, key) => ['ADMIN', 'SUPER_ADMIN'].includes(user.role) || user.permissions?.[key] !== false
export function enforcePermissions(req, res, next) {
 const path = req.path.toLowerCase()
 const check = key => { if (!allowed(req.user, key)) throw new HttpError(403, 'Permission disabled: ' + key) }
 if (path.startsWith('/notifications')) check('inbox')
 if (path.startsWith('/people')) check('activity')
 if (path.startsWith('/issues') && req.method !== 'GET') {
  check(req.method === 'DELETE' ? 'delete' : req.method === 'POST' && /^\/issues\/?$/.test(path) ? 'create' : 'edit')
  if (Object.hasOwn(req.body ?? {}, 'assigneeId')) check('assign')
 }
 next()
}
