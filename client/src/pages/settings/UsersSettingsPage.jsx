import { useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import FieldPicker from '../../components/FieldPicker.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import { People } from '../../components/EmptyPictures.jsx'
import Avatar from '../../components/Avatar.jsx'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import ContextLink from '../../components/ContextLink.jsx'
import QueryState from '../../components/QueryState.jsx'
import { formatDayOf } from '../../lib/format.js'
import { canAll } from '../../lib/permissions.js'
import { useCan, useMe, useRoles, useSetUserActive, useUpdateUserRole, useUsers } from '../../lib/queries.js'
import RolesSettings from './RolesSettings.jsx'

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
    <li className="settings-row people-row">
      <Avatar name={user.name} />
      <span className="settings-row-main">
        <ContextLink to={`/people/${user.id}`} className="settings-row-title" name={user.name} openLabel="Open activity">
          {user.name}{isSelf && <span className="muted"> (you)</span>}
        </ContextLink>
        <span className="settings-description">
          {user.email} · {user.teams.length ? user.teams.map(team => team.key).join(', ') : 'No teams'}
        </span>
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

const matchesSearch = (user, term) => !term || `${user.name} ${user.email}`.toLowerCase().includes(term)

function PeopleList({ users, me, roleFilter, onRoleFilter }) {
  const searchId = useId()
  const updateRole = useUpdateUserRole()
  const roles = useRoles().data ?? []
  const setActive = useSetUserActive()
  const [search, setSearch] = useState('')
  const [confirming, setConfirming] = useState(null)
  const term = search.trim().toLowerCase()
  const shown = user => matchesSearch(user, term) && (!roleFilter || user.role?.id === roleFilter)
  const active = users.filter(user => !user.deactivatedAt)
  const deactivated = users.filter(user => user.deactivatedAt)
  const activeShown = active.filter(shown)
  const deactivatedShown = deactivated.filter(shown)
  const filtering = Boolean(term || roleFilter)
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
      <section className="settings-section" aria-label="People">
        <div className="people-toolbar">
          <label htmlFor={searchId} className="visually-hidden">Search people</label>
          <input id={searchId} className="input people-search" type="search" placeholder="Search by name or email"
            value={search} onChange={event => setSearch(event.target.value)} />
          <FieldPicker label="Role" aria-label="Show role" className="input people-role-filter" value={roleFilter}
            onChange={event => onRoleFilter(event.target.value)}>
            <option value="">All roles</option>
            {roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
          </FieldPicker>
        </div>
        {filtering && (
          <div className="people-results" role="status">
            <span>{activeShown.length === 1 ? '1 person' : `${activeShown.length} people`} shown of {active.length}</span>
            <button type="button" className="link-button" onClick={() => { setSearch(''); onRoleFilter('') }}>Clear</button>
          </div>
        )}
        {updateRole.isError && <p className="inline-error" role="alert">{updateRole.error.message}</p>}
        {activeShown.length
          ? (
            <ul className="settings-card settings-list">
              {activeShown.map(user => (
                <ActiveUserRow key={user.id} user={user} isSelf={user.id === me.id} roles={roles} me={me} updateRole={updateRole} onDeactivate={setConfirming} />
              ))}
            </ul>
          )
          : <EmptyState illustration={People} title="Nobody matches" description="Try another name, or show all roles." compact role="status" />}
      </section>
      {deactivatedShown.length > 0 && (
        <details className="settings-section people-deactivated" open={filtering || undefined}>
          <summary>Deactivated <span className="muted">{deactivatedShown.length}</span></summary>
          <p className="muted">They can’t sign in. Their issues, comments and history are kept.</p>
          {setActive.isError && !confirming && <p className="inline-error" role="alert">{setActive.error.message}</p>}
          <ul className="settings-card settings-list">
            {deactivatedShown.map(user => (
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
        </details>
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

function PeopleTab({ users, roleFilter, onRoleFilter }) {
  const me = useMe()
  return (
    <QueryState query={users} label="people" skeleton="settings" skeletonProps={{ count: 6 }}>
      {data => data.length === 0
        ? <EmptyState illustration={People} title="No people yet" description="People appear here once they sign in." />
        : <PeopleList users={data} me={me.data ?? {}} roleFilter={roleFilter} onRoleFilter={onRoleFilter} />}
    </QueryState>
  )
}

// Tabs that follow the keyboard pattern people expect: arrow keys move between them, Home and End jump to the ends.
function Tabs({ tabs, current, onChange, panelId }) {
  const refs = useRef({})
  function handleKey(event) {
    const keys = tabs.map(tab => tab.key)
    const index = keys.indexOf(current)
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: keys.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const key = keys[(next + keys.length) % keys.length]
    onChange(key)
    refs.current[key]?.focus()
  }
  return (
    <div className="people-tabs" role="tablist" aria-label="People and roles" onKeyDown={handleKey}>
      {tabs.map(tab => (
        <button key={tab.key} ref={node => { refs.current[tab.key] = node }} type="button" role="tab" id={`${panelId}-${tab.key}`}
          aria-selected={tab.key === current} aria-controls={panelId} tabIndex={tab.key === current ? 0 : -1}
          onClick={() => onChange(tab.key)}>
          {tab.label}{tab.count !== undefined && <span>{tab.count}</span>}
        </button>
      ))}
    </div>
  )
}

// Both tabs, for someone who manages people and roles. The tab and the role filter live in the address
// (?tab=roles, ?role=…), so a link or the back button lands on the same view.
function PeopleAndRoles() {
  const panelId = useId()
  const users = useUsers()
  const roles = useRoles()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'roles' ? 'roles' : 'people'
  const roleFilter = params.get('role') ?? ''
  const activeCount = users.data?.filter(user => !user.deactivatedAt).length

  const go = (nextTab, nextRole = '') => setParams(() => {
    const next = new URLSearchParams()
    if (nextTab === 'roles') next.set('tab', 'roles')
    if (nextRole) next.set('role', nextRole)
    return next
  })

  return (
    <>
      <Tabs panelId={panelId} current={tab} onChange={key => go(key, key === 'people' ? roleFilter : '')} tabs={[
        { key: 'people', label: 'People', count: activeCount },
        { key: 'roles', label: 'Roles', count: roles.data?.length },
      ]} />
      <div id={panelId} role="tabpanel" aria-labelledby={`${panelId}-${tab}`} className="people-panel">
        {tab === 'people'
          ? <PeopleTab users={users} roleFilter={roleFilter} onRoleFilter={role => go('people', role)} />
          : <RolesSettings onShowPeople={role => go('people', role)} />}
      </div>
    </>
  )
}

// Someone who manages only people: the list, with the role filter in the address too.
function PeopleOnly() {
  const users = useUsers()
  const [params, setParams] = useSearchParams()
  const roleFilter = params.get('role') ?? ''
  return <PeopleTab users={users} roleFilter={roleFilter} onRoleFilter={role => setParams(role ? { role } : {})} />
}

// People and roles in one page. Each part shows for those who can manage it (App.jsx lets in either); someone with
// both gets a tab for each.
export default function UsersSettingsPage() {
  const managesPeople = useCan('members.manage')
  const managesRoles = useCan('roles.manage')
  const both = managesPeople && managesRoles

  return (
    <>
      <header className="people-header">
        <h1>{both ? 'People and roles' : managesPeople ? 'People' : 'Roles'}</h1>
        <p className="muted">
          {both
            ? 'Who uses the app, and what each role lets them do. People see the work of the teams they’re in.'
            : managesPeople
              ? 'Who uses the app. Each person has one role, which decides what they can do.'
              : 'What each role lets people do.'}
        </p>
      </header>
      {both ? <PeopleAndRoles /> : managesPeople ? <PeopleOnly /> : <RolesSettings />}
    </>
  )
}
