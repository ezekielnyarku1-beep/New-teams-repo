import { useState } from 'react'
import { Link } from 'react-router'
import { Check, LockKeyhole, Search, ShieldCheck } from 'lucide-react'
import Avatar from '../../components/Avatar.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import { People } from '../../components/EmptyPictures.jsx'
import QueryState from '../../components/QueryState.jsx'
import { useMe, useUpdatePermissions, useUsers } from '../../lib/queries.js'
import './permissions.css'

// What a member can do. Admins can always do everything, so only members appear with switches.
const groups = [
  {
    title: 'See',
    items: [
      { key: 'activity', label: 'Activity', description: 'Activity feeds and the history of changes to issues.' },
      { key: 'inbox', label: 'Inbox', description: 'Their own notifications. Nobody can read someone else’s inbox.' },
    ],
  },
  {
    title: 'Do',
    items: [
      { key: 'create', label: 'Create', description: 'Add new issues to their teams.' },
      { key: 'edit', label: 'Edit', description: 'Change issues and write comments.' },
      { key: 'assign', label: 'Assign', description: 'Choose who an issue is assigned to.' },
      { key: 'delete', label: 'Delete', description: 'Delete issues they created.' },
    ],
  },
]
const items = groups.flatMap(group => group.items)
const keys = items.map(item => item.key)
const viewOnlyKeys = ['activity', 'inbox']

const isAdminRole = role => ['ADMIN', 'SUPER_ADMIN'].includes(role)
// A permission is on unless it was turned off, so everyone starts with full access.
const valuesOf = permissions => Object.fromEntries(keys.map(key => [key, permissions?.[key] !== false]))
const presets = {
  full: Object.fromEntries(keys.map(key => [key, true])),
  view: Object.fromEntries(keys.map(key => [key, viewOnlyKeys.includes(key)])),
}
const sameAs = (values, preset) => keys.every(key => values[key] === preset[key])

function accessSummary(values) {
  if (sameAs(values, presets.full)) return 'Full access'
  if (sameAs(values, presets.view)) return 'View only'
  return `Custom · ${keys.filter(key => values[key]).length} of ${keys.length}`
}

function MemberRow({ user }) {
  const save = useUpdatePermissions()
  const values = save.isPending ? save.variables.fields : valuesOf(user.permissions)
  const summary = accessSummary(values)

  function apply(next) {
    if (save.isPending || sameAs(next, values)) return
    save.mutate({ id: user.id, fields: next })
  }

  return (
    <li className="permission-row" aria-busy={save.isPending}>
      <div className="permission-row-head">
        <Avatar name={user.name} />
        <span className="permission-identity">
          <strong>{user.name}</strong>
          <span>{user.email}</span>
        </span>
        <span className="permission-status" role="status">
          {save.isPending ? 'Saving…' : save.isSuccess ? <><Check size={13} aria-hidden="true" /> Saved</> : null}
        </span>
        <div className="segmented permission-presets" role="group" aria-label={`Quick access for ${user.name}`}>
          <button type="button" aria-pressed={summary === 'Full access'} disabled={save.isPending} onClick={() => apply(presets.full)}>Full access</button>
          <button type="button" aria-pressed={summary === 'View only'} disabled={save.isPending} onClick={() => apply(presets.view)}>View only</button>
        </div>
      </div>
      <div className="permission-row-body">
        {groups.map(group => (
          <div key={group.title} className="permission-chip-group" role="group" aria-label={`${group.title} · ${user.name}`}>
            <span className="permission-chip-label" aria-hidden="true">{group.title}</span>
            {group.items.map(item => (
              <button
                key={item.key}
                type="button"
                className="permission-chip"
                aria-pressed={values[item.key]}
                aria-label={`${item.label} for ${user.name}`}
                title={item.description}
                disabled={save.isPending}
                onClick={() => apply({ ...values, [item.key]: !values[item.key] })}
              >
                <span className="permission-chip-mark" aria-hidden="true">{values[item.key] && <Check size={11} strokeWidth={3} />}</span>
                {item.label}
              </button>
            ))}
          </div>
        ))}
        {!save.isPending && summary.startsWith('Custom') && <span className="permission-summary">{summary}</span>}
      </div>
      {save.isError && <p className="inline-error permission-error" role="alert">{save.error.message}</p>}
    </li>
  )
}

function Legend() {
  return (
    <details className="permission-legend">
      <summary>What each permission allows</summary>
      <dl>
        {items.map(item => (
          <div key={item.key}>
            <dt>{item.label}</dt>
            <dd>{item.description}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

function PeopleLists({ users, meId }) {
  const [query, setQuery] = useState('')
  const active = users.filter(user => !user.deactivatedAt)
  const matches = user => `${user.name} ${user.email}`.toLowerCase().includes(query.trim().toLowerCase())
  const members = active.filter(user => !isAdminRole(user.role))
  const admins = active.filter(user => isAdminRole(user.role))
  const shownMembers = members.filter(matches)
  const shownAdmins = admins.filter(matches)
  const inactive = users.length - active.length

  return (
    <>
      {active.length > 6 && (
        <label className="permissions-search">
          <Search size={15} aria-hidden="true" />
          <span className="visually-hidden">Find a person</span>
          <input type="search" value={query} placeholder="Find a person" onChange={event => setQuery(event.target.value)} />
        </label>
      )}

      <section className="settings-section" aria-labelledby="permission-members-heading">
        <div className="permissions-section-head">
          <h2 id="permission-members-heading">Members <span className="muted">{members.length}</span></h2>
          <Legend />
        </div>
        {!members.length
          ? <EmptyState illustration={People} title="No members yet" description="Everyone here is an admin. Members you add will appear here." />
          : !shownMembers.length
            ? <p className="muted">No members match “{query.trim()}”.</p>
            : <ul className="settings-card permission-list">{shownMembers.map(user => <MemberRow key={user.id} user={user} />)}</ul>}
      </section>

      {admins.length > 0 && (
        <section className="settings-section" aria-labelledby="permission-admins-heading">
          <h2 id="permission-admins-heading">Admins <span className="muted">{admins.length}</span></h2>
          <p className="muted">Admins can do everything, in every team. To limit what someone can do, make them a member in <Link to="/settings/users" className="permissions-inline-link">Users and roles</Link>.</p>
          {shownAdmins.length > 0 && (
            <ul className="settings-card settings-list">
              {shownAdmins.map(user => (
                <li key={user.id} className="settings-row">
                  <Avatar name={user.name} />
                  <span className="settings-row-main">
                    <span className="settings-row-title">{user.name}{user.id === meId && <span className="muted"> (you)</span>}</span>
                    <span className="settings-description">{user.email}</span>
                  </span>
                  <span className="permission-admin-badge"><LockKeyhole size={12} aria-hidden="true" /> {user.role === 'SUPER_ADMIN' ? 'Super admin' : 'Admin'} · full access</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {inactive > 0 && (
        <p className="permissions-note muted">
          {inactive === 1 ? '1 deactivated person isn’t shown.' : `${inactive} deactivated people aren’t shown.`} They can’t sign in. <Link to="/settings/users" className="permissions-inline-link">Manage them in Users and roles</Link>.
        </p>
      )}
    </>
  )
}

export default function PermissionsPage() {
  const users = useUsers()
  const me = useMe()

  return (
    <>
      <header className="permissions-header">
        <h1>Permissions</h1>
        <p className="muted">
          Choose what each member can see and do. Changes save as soon as you click. Which teams someone can see is set by
          {' '}<Link to="/settings/teams" className="permissions-inline-link">team membership</Link>.
        </p>
      </header>
      <QueryState query={users} label="people" skeleton="settings">
        {data => <PeopleLists users={data} meId={me.data?.id} />}
      </QueryState>
      <p className="permissions-note muted"><ShieldCheck size={13} aria-hidden="true" /> Every change is recorded in the audit log.</p>
    </>
  )
}
