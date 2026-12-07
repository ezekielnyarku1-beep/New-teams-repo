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
import { canAll } from '../../lib/permissions.js'
import { useMe, useRoles, useSetUserActive, useUpdateUserRole, useUsers } from '../../lib/queries.js'

// Each person has one role. You can only give, change or take away a role that can do no more than yours (the server
// checks the same), which is what keeps admins from changing owners.
const strongerMessage = 'Their role can do things yours can’t, so you can’t change it.'

function RolePicker({ user, isSelf, roles, me, updateRole }) {
  const current = roles.find(role => role.id === user.role?.id)
  const stronger = current && !canAll(me, current.permissions)
  const saving = updateRole.isPending && updateRole.variables?.id === user.id
  return (
    <FieldPicker label="Role"
      className="input settings-role"
      aria-label={`Role for ${user.name}`}
      value={user.role?.id ?? ''}
      disabled={isSelf || stronger || saving || !roles.length}
      title={isSelf ? 'Someone else who manages people has to change your role.' : stronger ? strongerMessage : undefined}
      onChange={event => updateRole.mutate({ id: user.id, roleId: event.target.value })}
    >
      {roles.map(role => (
        <option key={role.id} value={role.id} disabled={!canAll(me, role.permissions)}>{role.name}</option>
      ))}
    </FieldPicker>
  )
}

function ActiveUserRow({ user, isSelf, roles, me, updateRole, onDeactivate }) {
  const current = roles.find(role => role.id === user.role?.id)
  const stronger = current && !canAll(me, current.permissions)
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
      <RolePicker user={user} isSelf={isSelf} roles={roles} me={me} updateRole={updateRole} />
      {!isSelf && !stronger && (
        <button type="button" className="button settings-danger" aria-label={`Deactivate ${user.name}`} onClick={() => onDeactivate(user)}>
          Deactivate
        </button>
      )}
    </li>
  )
}

function UserLists({ users, me }) {
  const updateRole = useUpdateUserRole()
  const roles = useRoles().data ?? []
  const setActive = useSetUserActive()
  const [confirming, setConfirming] = useState(null)
  const active = users.filter(user => !user.deactivatedAt)
  const deactivated = users.filter(user => user.deactivatedAt)
  const strongerThanMe = user => {
    const role = roles.find(each => each.id === user.role?.id)
    return Boolean(role) && !canAll(me, role.permissions)
  }

  function close() {
    setConfirming(null)
    setActive.reset()
  }

  return (
    <>
      <section className="settings-section" aria-labelledby="users-heading">
        <h2 id="users-heading">Workspace members <span className="muted">{active.length}</span></h2>
        <p className="muted">
          Each person has one role, which decides what they can do. They see the work of the teams they’re in. See what
          each role allows, or make your own, in <Link to="/settings/roles" className="settings-inline-link">Roles</Link>.
        </p>
        {updateRole.isError && <p className="inline-error" role="alert">{updateRole.error.message}</p>}
        <ul className="settings-card settings-list">
          {active.map(user => (
            <ActiveUserRow key={user.id} user={user} isSelf={user.id === me.id} roles={roles} me={me} updateRole={updateRole} onDeactivate={setConfirming} />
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
                  <span className="settings-description">{user.email} · {user.role?.name} · deactivated {formatDayOf(user.deactivatedAt)}</span>
                </span>
                <button type="button" className="button" disabled={setActive.isPending || strongerThanMe(user)}
                  title={strongerThanMe(user) ? strongerMessage : undefined}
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

  return (
    <>
      <h1>People</h1>
      <QueryState query={users} label="people" skeleton="settings" skeletonProps={{ count: 6 }}>
        {data => data.length === 0
          ? <EmptyState illustration={People} title="No people yet" description="Workspace members and their roles appear here." />
          : <UserLists users={data} me={me.data ?? {}} />}
      </QueryState>
    </>
  )
}
