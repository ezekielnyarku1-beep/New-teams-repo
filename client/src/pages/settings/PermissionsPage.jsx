import { useState } from 'react'
import { Link } from 'react-router'
import { ShieldCheck, Search, ChevronDown, LockKeyhole, ArrowUpRight } from 'lucide-react'
import Avatar from '../../components/Avatar.jsx'
import { useUsers, useUpdatePermissions } from '../../lib/queries.js'
import QueryState from '../../components/QueryState.jsx'
import './permissions.css'

const groups = [
  { title: 'Visibility', items: [['activity', 'Activity & history', 'View activity feeds and changes to issues.'], ['inbox', 'Personal inbox', 'Read notifications addressed to them.']] },
  { title: 'Issue actions', items: [['create', 'Create issues', 'Add new work to their teams.'], ['edit', 'Edit & comment', 'Update issues and contribute comments.'], ['assign', 'Assign people', 'Change the person responsible.'], ['delete', 'Delete own issues', 'Remove issues they created.']] },
]
const keys = groups.flatMap(group => group.items.map(([key]) => key))
const normalized = permissions => Object.fromEntries(keys.map(key => [key, permissions?.[key] !== false]))
const preset = name => Object.fromEntries(keys.map(key => [key, name === 'member' || ['activity', 'inbox'].includes(key)]))
function Person({ user, hidden }) {
  const [draft, setDraft] = useState(null)
  const save = useUpdatePermissions()
  const saved = normalized(user.permissions)
  const values = draft ?? saved
  const dirty = keys.some(key => values[key] !== saved[key])
  const admin = user.role === 'ADMIN'
  const activePreset = keys.every(key => values[key]) ? 'member' : keys.every(key => values[key] === preset('viewer')[key]) ? 'viewer' : 'custom'
  function change(next) { save.reset(); setDraft(next) }
  async function submit() {
    try { await save.mutateAsync({ id: user.id, fields: values }); setDraft(null) } catch { /* Error shown below. */ }
  }
  return <details className="permission-card" hidden={hidden}>
    <summary className="permission-person">
      <Avatar name={user.name} />
      <span className="permission-identity"><strong>{user.name}</strong><span>{user.email}</span></span>
      <span className="permission-badge">{user.deactivatedAt ? 'Inactive' : admin ? 'Admin' : activePreset}</span>
      {dirty && <span className="permission-unsaved">Unsaved</span>}
      <ChevronDown size={16} className="permission-chevron" aria-hidden="true" />
    </summary>
    {admin ? <div className="permission-admin"><LockKeyhole size={18} /><div><strong>Full workspace access</strong><p>Admins manage all teams, people, and settings. Their permissions cannot be restricted.</p></div></div> : <>
      <div className="permission-presets"><div><strong>Access preset</strong><p>Start with a preset, then customize below.</p></div>
        <div className="segmented" role="group" aria-label={'Access preset for ' + user.name}>
          {['member', 'viewer'].map(name => <button key={name} type="button" disabled={save.isPending} aria-pressed={activePreset === name} onClick={() => change(preset(name))}>{name === 'member' ? 'Member' : 'Viewer'}</button>)}
        </div>
      </div>
      {groups.map(group => <section className="permission-group" key={group.title} aria-label={group.title}>
        <h3>{group.title}</h3>
        <div>{group.items.map(([key, label, description]) => <label className="permission-control" key={key}>
          <span><strong>{label}</strong><small>{description}</small></span>
          <input type="checkbox" role="switch" aria-label={label + ' for ' + user.name} checked={values[key]} disabled={save.isPending} onChange={event => change({ ...values, [key]: event.target.checked })} />
        </label>)}</div>
      </section>)}
      <footer className="permission-footer">
        <span role="status">{save.isSuccess && !dirty ? 'Permissions saved' : dirty ? 'Unsaved changes' : 'All changes saved'}</span>
        <div><button type="button" className="button" disabled={!dirty || save.isPending} onClick={() => change(null)}>Reset</button><button type="button" className="button is-primary" disabled={!dirty || save.isPending} onClick={submit}>{save.isPending ? 'Saving...' : 'Save changes'}</button></div>
      </footer>
      {save.isError && <p className="inline-error permission-error" role="alert">{save.error.message}</p>}
    </>}
  </details>
}
export default function PermissionsPage() {
  const users = useUsers()
  const [search, setSearch] = useState('')
  const matches = user => (user.name + ' ' + user.email).toLowerCase().includes(search.trim().toLowerCase())
  return <div className="permissions-page">
    <header className="permissions-header"><span className="permissions-eyebrow"><ShieldCheck size={15} /> ADMIN SETTINGS</span><h1>Permissions</h1><p>Give everyone the right access to do their work.</p></header>
    <Link to="/settings/teams" className="permissions-team-link"><LockKeyhole size={20} /><span><strong>Team &amp; project access</strong><small>Manage visibility through team membership.</small></span><ArrowUpRight size={18} /></Link>
    <QueryState query={users} label="people">{data => <>
      <div className="permissions-toolbar"><h2>People <span>{data.length}</span></h2><label className="permissions-search"><Search size={16} /><input type="search" aria-label="Search people" placeholder="Search people..." value={search} onChange={event => setSearch(event.target.value)} /></label></div>
      <div className="permission-cards">{data.map(user => <Person key={user.id} user={user} hidden={!matches(user)} />)}</div>
      {!data.some(matches) && <div className="permissions-empty"><Search size={24} /><h2>No people found</h2><p>Try a different name or email address.</p></div>}
      <p className="permissions-note"><LockKeyhole size={13} /> Inboxes stay private. People only see their own notifications.</p>
    </>}</QueryState>
  </div>
}
