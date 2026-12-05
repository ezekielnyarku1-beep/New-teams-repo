import { useState } from 'react'
import { Link } from 'react-router'
import FieldPicker from '../../components/FieldPicker.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import { People } from '../../components/EmptyPictures.jsx'
import Avatar from '../../components/Avatar.jsx'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import ContextLink from '../../components/ContextLink.jsx'
import QueryState from '../../components/QueryState.jsx'
import { formatDayOf } from '../../lib/format.js'
import { useIsSuperAdmin, useMe, useRoles, useSetUserAccessRole, useSetUserActive, useUpdateUserRole, useUsers } from '../../lib/queries.js'

const isAdminRole = role => ['ADMIN', 'SUPER_ADMIN'].includes(role)
const superAdminOnly = 'Only a super admin can change an admin.'

// A member's custom role (Viewer, Auditor...), which decides which pages they can open. Without one they have normal
// member access. Admins always have full access.
function AccessRolePicker({ user, roles, setAccessRole }) {
  if (isAdminRole(user.role)) return <span className="settings-access-role muted" title="Admins always have full access.">Full access</span>
  const saving = setAccessRole.isPending && setAccessRole.variables?.id === user.id
  return (
    <FieldPicker label="Access level"
      className="input settings-access-role"
      aria-label={`Access level for ${user.name}`}
      value={user.accessRole?.id ?? ''}
      disabled={saving}
      title={roles.length ? undefined : 'Create access levels in Settings → Access levels.'}
      onChange={event => setAccessRole.mutate({ id: user.id, accessRoleId: event.target.value || null })}
    >
      <option value="">Normal member</option>
      {roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
    </FieldPicker>
  )
}

function ActiveUserRow({ user, isSelf, canManageAdmins, updateRole, onDeactivate, roles, setAccessRole }) {
  // Admins manage members only; an admin's or super admin's row is locked unless you're a super admin.
  const locked = isAdminRole(user.role) && !canManageAdmins
  return (
    <li className="settings-row">
      <Avatar name={user.name} />
      <span className="settings-row-main">
        <ContextLink to={`/people/${user.id}`} className="settings-row-title" name={user.name} openLabel="Open activity">
          {user.name}{isSelf && <span className="muted"> (you)</span>}
        </ContextLink>
        <span className="settings-description">{user.email}</span>
      </span>
      <span className="settings-row-meta muted">
        {user.teams.length ? user.teams.map(team => team.key).join(', ') : 'No teams'}
      </span>
      <FieldPicker label="Role"
        className="input settings-role"
        aria-label={`Role for ${user.name}`}
        value={user.role}
        disabled={isSelf || locked || updateRole.isPending}
        title={isSelf ? 'Another admin has to change your role.' : locked ? superAdminOnly : undefined}
        onChange={event => updateRole.mutate({ id: user.id, role: event.target.value })}
      >
        <option value="SUPER_ADMIN" disabled={!canManageAdmins}>Super admin</option>
        <option value="ADMIN" disabled={!canManageAdmins}>Admin</option>
        <option value="MEMBER">Member</option>
      </FieldPicker>
      <AccessRolePicker user={user} roles={roles} setAccessRole={setAccessRole} />
      {!isSelf && !locked && (
        <button type="button" className="button settings-danger" aria-label={`Deactivate ${user.name}`} onClick={() => onDeactivate(user)}>
          Deactivate
        </button>
      )}
    </li>
  )
}

function UserLists({ users, meId, canManageAdmins }) {
  const updateRole = useUpdateUserRole()
  const setAccessRole = useSetUserAccessRole()
  const roles = useRoles().data ?? []
  const setActive = useSetUserActive()
  const [confirming, setConfirming] = useState(null)
  const active = users.filter(user => !user.deactivatedAt)
  const deactivated = users.filter(user => user.deactivatedAt)

  function close() {
    setConfirming(null)
    setActive.reset()
  }

  return (
    <>
      <section className="settings-section" aria-labelledby="users-heading">
        <h2 id="users-heading">Workspace members <span className="muted">{active.length}</span></h2>
        <p className="muted">
          Super admins manage admins and workspace settings. Admins see every team and manage members. Members see only their own teams.
          Give a member a <Link to="/settings/roles" className="settings-inline-link">access level</Link> to choose which pages they can open and what they can do there.
        </p>
        {updateRole.isError && <p className="inline-error" role="alert">{updateRole.error.message}</p>}
        {setAccessRole.isError && <p className="inline-error" role="alert">{setAccessRole.error.message}</p>}
        <ul className="settings-card settings-list">
          {active.map(user => (
            <ActiveUserRow key={user.id} user={user} isSelf={user.id === meId} canManageAdmins={canManageAdmins} updateRole={updateRole}
              onDeactivate={setConfirming} roles={roles} setAccessRole={setAccessRole} />
          ))}
        </ul>
      </section>
      {deactivated.length > 0 && (
        <section className="settings-section" aria-labelledby="deactivated-heading">
          <h2 id="deactivated-heading">Deactivated <span className="muted">{deactivated.length}</span></h2>
          <p className="muted">They can’t sign in. Their issues, comments and history are kept.</p>
          {setActive.isError && !confirming && <p className="inline-error" role="alert">{setActive.error.message}</p>}
          <ul className="settings-card settings-list">
            {deactivated.map(user => (
              <li key={user.id} className="settings-row is-inactive">
                <Avatar name={user.name} />
                <span className="settings-row-main">
                  <span className="settings-row-title">{user.name}</span>
                  <span className="settings-description">{user.email} · deactivated {formatDayOf(user.deactivatedAt)}</span>
                </span>
                <button type="button" className="button" disabled={setActive.isPending || (isAdminRole(user.role) && !canManageAdmins)}
                  title={isAdminRole(user.role) && !canManageAdmins ? superAdminOnly : undefined}
                  onClick={() => setActive.mutate({ id: user.id, active: true })}>
                  Reactivate
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {confirming && (
        <ConfirmDialog
          title={`Deactivate ${confirming.name}?`}
          confirmLabel="Deactivate"
          danger
          pending={setActive.isPending}
          error={setActive.error}
          onClose={close}
          onConfirm={() => setActive.mutate({ id: confirming.id, active: false }, { onSuccess: close })}
        >
          <p>They’ll be signed out, removed from {confirming.teams.length ? confirming.teams.map(team => team.name).join(', ') : 'all teams'}, and won’t be able to sign in.</p>
          <p>Their issues, comments and history stay. You can reactivate them at any time, then add them back to teams.</p>
        </ConfirmDialog>
      )}
    </>
  )
}

export default function UsersSettingsPage() {
  const users = useUsers()
  const me = useMe()
  const isSuperAdmin = useIsSuperAdmin()

  return (
    <>
      <h1>Users and access</h1>
      <QueryState query={users} label="users" skeleton="settings" skeletonProps={{ count: 6 }}>
        {data => data.length === 0
          ? <EmptyState illustration={People} title="No users yet" description="Workspace members and their roles appear here." />
          : <UserLists users={data} meId={me.data?.id} canManageAdmins={isSuperAdmin} />}
      </QueryState>
    </>
  )
}
