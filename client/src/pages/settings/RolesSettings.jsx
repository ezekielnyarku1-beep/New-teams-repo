import { useState } from 'react'
import { Lock, Plus, UsersRound } from 'lucide-react'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import Dialog from '../../components/Dialog.jsx'
import QueryState from '../../components/QueryState.jsx'
import { iconProps } from '../../lib/icons.js'
import { can } from '../../lib/permissions.js'
import { permissionGroups, togglePermission } from '../../lib/permissionItems.js'
import { useDeleteRole, useMe, useRoles, useSaveRole } from '../../lib/queries.js'
import './roles.css'

// "Issues: 6 of 6 · Projects: 1 of 2", leaving out areas the role has nothing in.
function summarize(permissions) {
  const parts = permissionGroups
    .map(group => ({ group, count: group.permissions.filter(permission => permissions.includes(permission.key)).length }))
    .filter(({ count }) => count)
    .map(({ group, count }) => `${group.label}: ${count === group.permissions.length ? 'all' : `${count} of ${group.permissions.length}`}`)
  return parts.join(' · ')
}

// The permissions, grouped by area. Read-only for Owner and Admin; a permission the editor doesn't have is shown but
// can't be ticked, since nobody can give what they don't have.
function PermissionChecklist({ selected, onChange, readOnly, me }) {
  return (
    <div className="role-groups">
      {permissionGroups.map(group => {
        const Icon = group.icon
        return (
          <fieldset key={group.key} className="role-fieldset">
            <legend><Icon size={14} aria-hidden="true" />{group.label}</legend>
            {group.permissions.map(permission => {
              const mine = can(me, permission.key)
              const checked = selected.includes(permission.key)
              return (
                <label key={permission.key} className={`role-check${!readOnly && !mine ? ' is-unavailable' : ''}`}
                  title={!readOnly && !mine ? 'Your own role doesn’t have this, so you can’t give it.' : undefined}>
                  <input type="checkbox" checked={checked} disabled={readOnly || (!mine && !checked)}
                    onChange={event => onChange(togglePermission(selected, permission.key, event.target.checked))} />
                  <span>
                    <span className="role-permission-name">{permission.label}</span>
                    <span className="role-permission-description">{permission.description}</span>
                  </span>
                </label>
              )
            })}
          </fieldset>
        )
      })}
    </div>
  )
}

function RoleForm({ role, roles, onClose }) {
  const save = useSaveRole()
  const me = useMe().data
  const readOnly = Boolean(role?.locked)
  const [name, setName] = useState(role?.name ?? '')
  const [description, setDescription] = useState(role?.description ?? '')
  const [permissions, setPermissions] = useState(role?.permissions ?? roles.find(each => each.key === 'viewer')?.permissions ?? [])
  const blocked = !name.trim() || !permissions.length

  function submit(event) {
    event.preventDefault()
    if (readOnly || blocked || save.isPending) return
    const fields = { description: description.trim(), permissions, ...(!role?.builtIn && { name: name.trim() }) }
    save.mutate({ id: role?.id, fields }, { onSuccess: onClose })
  }

  return (
    <form className="dialog-form role-form" onSubmit={submit}>
      <h2>{role ? (readOnly ? role.name : `Edit ${role.name}`) : 'New role'}</h2>
      {readOnly && (
        <p className="role-note"><Lock size={14} aria-hidden="true" />{role.name} is built in and always has these permissions, so it can’t be changed.</p>
      )}
      {!readOnly && (
        <>
          <label>
            Name
            <input className="input" value={name} maxLength={40} required data-autofocus disabled={role?.builtIn}
              placeholder="For example: Auditor, Team lead, Client" onChange={event => setName(event.target.value)} />
          </label>
          <label>
            Description <span className="role-optional">(optional)</span>
            <input className="input" value={description} maxLength={200} placeholder="Who this role is for"
              onChange={event => setDescription(event.target.value)} />
          </label>
          {!role && (
            <label>
              Start from
              <select className="input" defaultValue="role_viewer"
                onChange={event => setPermissions(roles.find(each => each.id === event.target.value)?.permissions ?? [])}>
                <option value="" disabled>Choose a role to copy</option>
                {roles.map(each => <option key={each.id} value={each.id}>{each.name}</option>)}
              </select>
            </label>
          )}
        </>
      )}
      <PermissionChecklist selected={permissions} onChange={setPermissions} readOnly={readOnly} me={me} />
      {!readOnly && !permissions.length && <p className="inline-error role-hint" role="alert">Give this role at least one permission.</p>}
      {!readOnly && <p className="muted role-hint">People only see the work of teams they’re in. Changes apply to everyone with this role straight away.</p>}
      {save.isError && <p className="inline-error" role="alert">The role was not saved: {save.error.message}</p>}
      <div className="dialog-actions">
        <button type="button" className="button" onClick={onClose}>{readOnly ? 'Close' : 'Cancel'}</button>
        {!readOnly && (
          <button type="submit" className="button is-primary" disabled={blocked || save.isPending}>
            {save.isPending ? 'Saving…' : role ? `Save${role.memberCount ? ` for ${role.memberCount === 1 ? '1 person' : `${role.memberCount} people`}` : ''}` : 'Create role'}
          </button>
        )}
      </div>
    </form>
  )
}

function RoleRow({ role, onOpen, onDelete, onShowPeople }) {
  const people = role.memberCount === 1 ? '1 person' : `${role.memberCount} people`
  return (
    <li className="settings-row role-row">
      <span className="settings-row-main">
        <span className="settings-row-title">
          {role.name}
          {role.locked && <span className="role-badge"><Lock size={11} aria-hidden="true" />Built in</span>}
          {role.builtIn && !role.locked && <span className="role-badge">Built in</span>}
          {role.isDefault && <span className="role-badge">New people get this</span>}
        </span>
        {role.description && <span className="settings-description">{role.description}</span>}
        <span className="role-facts">
          <span>{summarize(role.permissions)}</span>
          {role.memberCount && onShowPeople
            ? <button type="button" className="link-button role-people" onClick={() => onShowPeople(role.id)}>
                <UsersRound size={13} aria-hidden="true" />{people}<span className="visually-hidden"> with {role.name}</span> ›
              </button>
            : <span><UsersRound size={13} aria-hidden="true" />{people}</span>}
        </span>
      </span>
      <button type="button" className="button" onClick={() => onOpen(role)}>
        {role.locked ? 'View' : 'Edit'}<span className="visually-hidden"> {role.name}</span>
      </button>
      {!role.builtIn && (
        <button type="button" className="button settings-danger" onClick={() => onDelete(role)}>
          Delete<span className="visually-hidden"> {role.name}</span>
        </button>
      )}
    </li>
  )
}

function RoleList({ roles, onShowPeople }) {
  const remove = useDeleteRole()
  const [open, setOpen] = useState(null)
  const [deleting, setDeleting] = useState(null)

  function closeDelete() {
    setDeleting(null)
    remove.reset()
  }

  return (
    <>
      <ul className="settings-card settings-list">
        {roles.map(role => <RoleRow key={role.id} role={role} onOpen={setOpen} onDelete={setDeleting} onShowPeople={onShowPeople} />)}
      </ul>
      {open && (
        <Dialog label={open.name} className="is-form" onClose={() => setOpen(null)}>
          <RoleForm role={open} roles={roles} onClose={() => setOpen(null)} />
        </Dialog>
      )}
      {deleting && (deleting.memberCount ? (
        <ConfirmDialog title={`${deleting.name} is still in use`} confirmLabel={onShowPeople ? 'Show them' : 'OK'} onClose={closeDelete}
          onConfirm={() => { closeDelete(); onShowPeople?.(deleting.id) }}>
          <p>{deleting.memberCount === 1 ? '1 person has' : `${deleting.memberCount} people have`} this role. Give them another role before deleting it.</p>
        </ConfirmDialog>
      ) : (
        <ConfirmDialog title={`Delete ${deleting.name}?`} confirmLabel="Delete role" danger pending={remove.isPending} error={remove.error}
          onClose={closeDelete} onConfirm={() => remove.mutate(deleting.id, { onSuccess: closeDelete })}>
          <p>Nobody has this role, so nobody’s access changes.</p>
        </ConfirmDialog>
      ))}
    </>
  )
}

// The Roles tab of People and roles: shown to anyone who can manage roles. onShowPeople(roleId), when given, opens
// the People tab filtered to that role.
export default function RolesSettings({ onShowPeople }) {
  const roles = useRoles()
  const [creating, setCreating] = useState(false)

  return (
    <>
      <section className="settings-section" aria-label="Roles">
        <div className="roles-header">
          <p className="muted roles-lead">
            A role is a list of what someone can do. Owner and Admin are built in and can’t be changed; you can adjust the
            others or make your own.
          </p>
          <button type="button" className="button is-primary" onClick={() => setCreating(true)}><Plus {...iconProps} />New role</button>
        </div>
        <QueryState query={roles} label="roles" skeleton="settings">
          {data => <RoleList roles={data} onShowPeople={onShowPeople} />}
        </QueryState>
      </section>
      {creating && roles.data && (
        <Dialog label="New role" className="is-form" onClose={() => setCreating(false)}>
          <RoleForm roles={roles.data} onClose={() => setCreating(false)} />
        </Dialog>
      )}
    </>
  )
}
