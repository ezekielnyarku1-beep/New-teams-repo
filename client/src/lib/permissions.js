// Member permissions, mirrored from server/src/permissions.js so the app hides what the server would refuse.
// Admins and super admins can always do everything; a member can unless an admin turned the switch off.
export const roleNames = { SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', MEMBER: 'Member' }

export const isAdminRole = role => ['ADMIN', 'SUPER_ADMIN'].includes(role)

export const canUse = (me, key) => Boolean(me && (isAdminRole(me.role) || me.permissions?.[key] !== false))

// Shown where an action is locked, in the same words the server uses.
export const permissionOffMessages = {
  activity: 'An admin has turned off activity for you.',
  create: 'An admin has turned off creating issues for you.',
  edit: 'An admin has turned off editing issues and comments for you.',
  assign: 'An admin has turned off assigning issues for you.',
  delete: 'An admin has turned off deleting issues for you.',
}
