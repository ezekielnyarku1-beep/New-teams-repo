import { useState } from 'react'
import { Link } from 'react-router'
import { Activity, Check, Inbox, LoaderCircle, LockKeyhole, Pencil, Plus, Search, ShieldCheck, Trash2, UserRoundPlus } from 'lucide-react'
import Avatar from '../../components/Avatar.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import FieldPicker from '../../components/FieldPicker.jsx'
import { People } from '../../components/EmptyPictures.jsx'
import QueryState from '../../components/QueryState.jsx'
import StatRing from '../../components/StatRing.jsx'
import { useMe, useUpdatePermissions, useUsers } from '../../lib/queries.js'
import './permissions.css'

// What a member can do. Admins can always do everything, so only members get switches.
const groups = [
  {
    title: 'Can see',
    items: [
      { key: 'activity', label: 'Activity', icon: Activity, description: 'Activity feeds and the history of changes to issues.' },
      { key: 'inbox', label: 'Inbox', icon: Inbox, description: 'Their own notifications. Nobody can read someone else’s inbox.' },
    ],
  },
  {
    title: 'Can do',
    items: [
      { key: 'create', label: 'Create', icon: Plus, description: 'Add new issues and sub-issues to their teams.' },
      { key: 'edit', label: 'Edit', icon: Pencil, description: 'Change issues, link blockers, and write, edit or delete their own comments.' },
      { key: 'assign', label: 'Assign', icon: UserRoundPlus, description: 'Choose who an issue is assigned to.' },
      { key: 'delete', label: 'Delete', icon: Trash2, description: 'Delete issues they created. Comments are covered by Edit.' },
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
const levelOf = values => (sameAs(values, presets.full) ? 'full' : sameAs(values, presets.view) ? 'view' : 'custom')

function MemberRow({ user }) {
  const save = useUpdatePermissions()
  const values = save.isPending ? save.variables.fields : valuesOf(user.permissions)
  const level = levelOf(values)

  function apply(next) {
    if (save.isPending || sameAs(next, values)) return
    save.mutate({ id: user.id, fields: next })
  }

  return (
    <tr className="permission-row" aria-busy={save.isPending} data-level={level}>
      <th scope="row" className="permission-person">
        <Avatar name={user.name} />
        <span className="permission-identity">
          <span className="permission-name">{user.name}</span>
          <span className="permission-email">{user.email}</span>
          {save.isError && <span className="inline-error permission-row-error" role="alert">{save.error.message}</span>}
        </span>
        <span className="permission-status" role="status">
          {save.isPending
            ? <LoaderCircle size={14} className="permission-spinner" aria-label="Saving" />
            : save.isSuccess ? <Check size={14} aria-label="Saved" /> : null}
        </span>
      </th>
      {items.map((item, index) => (
        <td key={item.key} className={index === viewOnlyKeys.length ? 'permission-cell is-group-start' : 'permission-cell'} data-label={item.label}>
          <input
            type="checkbox"
            role="switch"
            className="permission-switch"
            checked={values[item.key]}
            disabled={save.isPending}
            aria-label={`${item.label} for ${user.name}`}
            title={item.description}
            onChange={event => apply({ ...values, [item.key]: event.target.checked })}
          />
        </td>
      ))}
      <td className="permission-level">
        <FieldPicker
          label="Access"
          aria-label={`Access for ${user.name}`}
          className="input permission-level-select"
          value={level}
          disabled={save.isPending}
          onChange={event => presets[event.target.value] && apply(presets[event.target.value])}
        >
          <option value="full">Full access</option>
          <option value="view">View only</option>
          {level === 'custom' && <option value="custom">Custom</option>}
        </FieldPicker>
      </td>
    </tr>
  )
}

function MemberTable({ members }) {
  return (
    <div className="permission-table-wrap">
      <table className="permission-table">
        <colgroup>
          <col className="permission-col-person" />
          {items.map(item => <col key={item.key} className="permission-col-switch" />)}
          <col className="permission-col-level" />
        </colgroup>
        <thead>
          <tr className="permission-group-row">
            <td />
            {groups.map((group, index) => (
              <th key={group.title} scope="colgroup" colSpan={group.items.length} className={index ? 'is-group-start' : undefined}>{group.title}</th>
            ))}
            <td />
          </tr>
          <tr className="permission-head-row">
            <th scope="col" className="permission-head-person">Member</th>
            {items.map((item, index) => {
              const Icon = item.icon
              return (
                <th key={item.key} scope="col" title={item.description} className={index === viewOnlyKeys.length ? 'is-group-start' : undefined}>
                  <span className="permission-head"><Icon size={15} aria-hidden="true" />{item.label}</span>
                </th>
              )
            })}
            <th scope="col" className="permission-head-level">Access</th>
          </tr>
        </thead>
        <tbody>
          {members.map(user => <MemberRow key={user.id} user={user} />)}
        </tbody>
      </table>
    </div>
  )
}

function Legend() {
  return (
    <details className="permission-legend">
      <summary>What does each one allow?</summary>
      <dl>
        {items.map(item => {
          const Icon = item.icon
          return (
            <div key={item.key}>
              <dt><Icon size={14} aria-hidden="true" />{item.label}</dt>
              <dd>{item.description}</dd>
            </div>
          )
        })}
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
  const limited = members.filter(user => levelOf(valuesOf(user.permissions)) !== 'full').length

  return (
    <>
      <div className="permission-overview" aria-label="Summary">
        <div>
          <StatRing value={members.length} total={Math.max(active.length, 1)} size={36} strokeWidth={3.5} tone="accent" label={`${members.length} of ${active.length} active people are members`} />
          <div><strong>{members.length}</strong><span>{members.length === 1 ? 'member' : 'members'}</span></div>
        </div>
        <div>
          <StatRing value={limited} total={Math.max(members.length, 1)} size={36} strokeWidth={3.5} tone="todo" label={`${limited} of ${members.length} members have limited access`} />
          <div><strong>{limited}</strong><span>with limited access</span></div>
        </div>
        <div>
          <StatRing value={admins.length} total={Math.max(active.length, 1)} size={36} strokeWidth={3.5} tone="done" label={`${admins.length} of ${active.length} active people are admins`} />
          <div><strong>{admins.length}</strong><span>{admins.length === 1 ? 'admin, full access' : 'admins, full access'}</span></div>
        </div>
      </div>

      <section className="settings-section" aria-labelledby="permission-members-heading">
        <div className="permissions-section-head">
          <h2 id="permission-members-heading">Members</h2>
          {active.length > 6 && (
            <label className="permissions-search">
              <Search size={14} aria-hidden="true" />
              <span className="visually-hidden">Find a person</span>
              <input type="search" value={query} placeholder="Find a person" onChange={event => setQuery(event.target.value)} />
            </label>
          )}
        </div>
        {!members.length
          ? <EmptyState illustration={People} title="No members yet" description="Everyone here is an admin. Members you add will appear here." />
          : !shownMembers.length
            ? <p className="muted">No members match “{query.trim()}”.</p>
            : <MemberTable members={shownMembers} />}
        <Legend />
      </section>

      {admins.length > 0 && (
        <section className="settings-section" aria-labelledby="permission-admins-heading">
          <h2 id="permission-admins-heading">Admins</h2>
          <p className="muted permissions-lead">Admins can do everything, in every team. To limit someone, make them a member in <Link to="/settings/users" className="permissions-inline-link">Users and roles</Link>.</p>
          {shownAdmins.length > 0 && (
            <ul className="permission-admins">
              {shownAdmins.map(user => (
                <li key={user.id}>
                  <Avatar name={user.name} />
                  <span className="permission-name">{user.name}{user.id === meId && <span className="muted"> (you)</span>}</span>
                  <span className="permission-admin-badge"><LockKeyhole size={11} aria-hidden="true" />{user.role === 'SUPER_ADMIN' ? 'Super admin' : 'Admin'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {inactive > 0 && (
        <p className="permissions-note muted">
          {inactive === 1 ? '1 deactivated person isn’t shown.' : `${inactive} deactivated people aren’t shown.`}{' '}
          <Link to="/settings/users" className="permissions-inline-link">Manage them in Users and roles</Link>.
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
        <p className="muted permissions-lead">
          Switch things on or off for each member. Changes save straight away. Which teams someone can see is set by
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
