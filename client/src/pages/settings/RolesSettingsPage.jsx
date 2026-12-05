import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Eye, FolderKanban, LayoutList, Plus, UsersRound } from 'lucide-react'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import Dialog from '../../components/Dialog.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import { Access } from '../../components/EmptyPictures.jsx'
import QueryState from '../../components/QueryState.jsx'
import { iconProps } from '../../lib/icons.js'
import { issueActions, levelLabels, rolePages, rolePresets } from '../../lib/permissionItems.js'
import { useDeleteRole, useProjects, useRoles, useSaveRole } from '../../lib/queries.js'
import './roles.css'

const settingKeys = [...rolePages.map(page => page.key), ...issueActions.map(action => action.key)]
const sameAccess = (a, b) => settingKeys.every(key => a[key] === b[key])
const presetOf = access => rolePresets.find(preset => sameAccess(preset.access, access))

// "Issues: view only · Audit log: view only", leaving out pages with no access.
function describeAccess(access) {
  const preset = presetOf(access)
  if (preset) return preset.label
  return rolePages.filter(page => access[page.key] !== 'none')
    .map(page => `${page.label}: ${levelLabels[access[page.key]].toLowerCase()}`).join(' · ')
}

function describeScope(role) {
  if (role.allProjects) return 'Everything in their teams'
  return `Only ${role.projects.map(project => project.name).join(', ')}`
}

// Projects grouped under their team, for the "only these projects" checklist.
function ProjectChecklist({ projects, selected, onToggle }) {
  const teams = [...new Map(projects.map(project => [project.team.key, project.team])).values()]
    .sort((a, b) => a.name.localeCompare(b.name))
  if (!projects.length) return <p className="muted role-hint">There are no active projects yet. Create one first.</p>
  return (
    <div className="role-projects">
      {teams.map(team => (
        <fieldset key={team.key} className="role-project-team">
          <legend>{team.name} <span className="muted">{team.key}</span></legend>
          {projects.filter(project => project.team.key === team.key).map(project => (
            <label key={project.id} className="role-check">
              <input type="checkbox" checked={selected.includes(project.id)} onChange={() => onToggle(project.id)} />
              <span>{project.name}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  )
}

// One row per page: No access, View only, or Can edit (where the page allows it).
function PageAccessTable({ access, onChange }) {
  return (
    <table className="role-pages">
      <thead>
        <tr>
          <th scope="col">Page</th>
          {Object.values(levelLabels).map(label => <th key={label} scope="col">{label}</th>)}
        </tr>
      </thead>
      <tbody>
        {rolePages.map(page => {
          const Icon = page.icon
          return (
            <tr key={page.key} data-level={access[page.key]}>
              <th scope="row">
                <span className="role-permission-name"><Icon size={14} aria-hidden="true" />{page.label}</span>
                <span className="role-permission-description">{page.description}</span>
              </th>
              {Object.keys(levelLabels).map(level => (
                <td key={level} data-label={levelLabels[level]}>
                  {page.levels.includes(level)
                    ? <input type="radio" name={`role-page-${page.key}`} checked={access[page.key] === level}
                      aria-label={`${page.label}: ${levelLabels[level]}`} onChange={() => onChange({ [page.key]: level })} />
                    : <span className="role-level-none" aria-hidden="true">—</span>}
                </td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function RoleForm({ role, onClose }) {
  const save = useSaveRole()
  const projects = useProjects()
  const [name, setName] = useState(role?.name ?? '')
  const [description, setDescription] = useState(role?.description ?? '')
  const [access, setAccess] = useState(role?.access ?? rolePresets.find(preset => preset.id === 'viewer').access)
  const [allProjects, setAllProjects] = useState(role?.allProjects ?? true)
  const [projectIds, setProjectIds] = useState(role?.projects.map(project => project.id) ?? [])
  const change = values => setAccess(current => ({ ...current, ...values }))
  const needsProjects = !allProjects && !projectIds.length
  const noPages = rolePages.every(page => access[page.key] === 'none')
  const seesIssues = ['overview', 'issues', 'projects'].some(key => access[key] !== 'none')
  const blocked = !name.trim() || needsProjects || noPages

  function toggleProject(id) {
    setProjectIds(current => (current.includes(id) ? current.filter(each => each !== id) : [...current, id]))
  }

  function submit(event) {
    event.preventDefault()
    if (blocked || save.isPending) return
    const fields = { name: name.trim(), description: description.trim(), access, allProjects, ...(!allProjects && { projectIds }) }
    save.mutate({ id: role?.id, fields }, { onSuccess: onClose })
  }

  return (
    <form className="dialog-form role-form" onSubmit={submit}>
      <h2>{role ? `Edit ${role.name}` : 'New access level'}</h2>
      <label>
        Name
        <input className="input" value={name} maxLength={40} required data-autofocus placeholder="For example: Viewer, Auditor, Team lead"
          onChange={event => setName(event.target.value)} />
      </label>
      <label>
        Description <span className="role-optional">(optional)</span>
        <input className="input" value={description} maxLength={200} placeholder="Who this access level is for"
          onChange={event => setDescription(event.target.value)} />
      </label>

      <fieldset className="role-fieldset">
        <legend>Pages they can open</legend>
        <div className="role-presets">
          <span className="muted">Start from</span>
          {rolePresets.map(preset => (
            <button key={preset.id} type="button" className="button" aria-pressed={sameAccess(preset.access, access)}
              onClick={() => setAccess(preset.access)}>
              {preset.label}
            </button>
          ))}
        </div>
        <PageAccessTable access={access} onChange={change} />
        {noPages && <p className="inline-error role-hint" role="alert">Give this access level at least one page it can open.</p>}
        <p className="muted role-hint">They land on the first page they can open. Settings stay with admins.</p>
      </fieldset>

      {access.issues === 'edit' && (
        <fieldset className="role-fieldset">
          <legend>What they can do in Issues</legend>
          {issueActions.map(action => {
            const Icon = action.icon
            return (
              <label key={action.key} className="role-check">
                <input type="checkbox" checked={access[action.key]} onChange={event => change({ [action.key]: event.target.checked })} />
                <span>
                  <span className="role-permission-name"><Icon size={14} aria-hidden="true" />{action.label}</span>
                  <span className="role-permission-description">{action.description}</span>
                </span>
              </label>
            )
          })}
        </fieldset>
      )}

      {seesIssues && (
        <fieldset className="role-fieldset">
          <legend>Which work they see</legend>
          <label className="role-check">
            <input type="radio" name="role-scope" checked={allProjects} onChange={() => setAllProjects(true)} />
            <span>
              <span className="role-permission-name">Everything in their teams</span>
              <span className="role-permission-description">Every issue and project in the teams they belong to.</span>
            </span>
          </label>
          <label className="role-check">
            <input type="radio" name="role-scope" checked={!allProjects} onChange={() => setAllProjects(false)} />
            <span>
              <span className="role-permission-name">Only certain projects</span>
              <span className="role-permission-description">Just the issues in the projects you tick, inside their teams.</span>
            </span>
          </label>
          {!allProjects && (
            <QueryState query={projects} label="projects" skeleton="form">
              {data => <ProjectChecklist projects={data} selected={projectIds} onToggle={toggleProject} />}
            </QueryState>
          )}
          {needsProjects && <p className="muted role-hint">Tick at least one project.</p>}
        </fieldset>
      )}

      {save.isError && <p className="inline-error" role="alert">The access level was not saved: {save.error.message}</p>}
      <div className="dialog-actions">
        <button type="button" className="button" onClick={onClose}>Cancel</button>
        <button type="submit" className="button is-primary" disabled={blocked || save.isPending}>
          {save.isPending ? 'Saving…' : role ? 'Save' : 'Create access level'}
        </button>
      </div>
    </form>
  )
}

function RoleRow({ role, onEdit, onDelete }) {
  const people = role.memberCount === 1 ? '1 person' : `${role.memberCount} people`
  return (
    <li className="settings-row role-row">
      <span className="settings-row-main">
        <span className="settings-row-title">{role.name}</span>
        {role.description && <span className="settings-description">{role.description}</span>}
        <span className="role-facts">
          <span><LayoutList size={13} aria-hidden="true" />{describeAccess(role.access)}</span>
          <span>{role.allProjects ? <Eye size={13} aria-hidden="true" /> : <FolderKanban size={13} aria-hidden="true" />}{describeScope(role)}</span>
          <span><UsersRound size={13} aria-hidden="true" />{people}</span>
        </span>
      </span>
      <button type="button" className="button" onClick={() => onEdit(role)}>
        Edit<span className="visually-hidden"> {role.name}</span>
      </button>
      <button type="button" className="button settings-danger" onClick={() => onDelete(role)}>
        Delete<span className="visually-hidden"> {role.name}</span>
      </button>
    </li>
  )
}

function RoleList({ roles, onNew }) {
  const remove = useDeleteRole()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)

  function closeDelete() {
    setDeleting(null)
    remove.reset()
  }

  if (!roles.length) {
    return (
      <EmptyState illustration={Access} title="No access levels yet"
        description="Make an access level such as Viewer, Auditor or Team lead, choose which pages it can open, then give it to people.">
        <button type="button" className="button is-primary" onClick={onNew}><Plus {...iconProps} />New access level</button>
      </EmptyState>
    )
  }

  return (
    <>
      <ul className="settings-card settings-list">
        {roles.map(role => <RoleRow key={role.id} role={role} onEdit={setEditing} onDelete={setDeleting} />)}
      </ul>
      {editing && (
        <Dialog label={`Edit ${editing.name}`} className="is-form" onClose={() => setEditing(null)}>
          <RoleForm role={editing} onClose={() => setEditing(null)} />
        </Dialog>
      )}
      {deleting && (deleting.memberCount ? (
        <ConfirmDialog title={`${deleting.name} is still in use`} confirmLabel="Go to Users and access" onClose={closeDelete}
          onConfirm={() => navigate('/settings/users')}>
          <p>{deleting.memberCount === 1 ? '1 person has' : `${deleting.memberCount} people have`} this access level. Give them another one, or none, before deleting it.</p>
        </ConfirmDialog>
      ) : (
        <ConfirmDialog title={`Delete ${deleting.name}?`} confirmLabel="Delete access level" danger pending={remove.isPending} error={remove.error}
          onClose={closeDelete} onConfirm={() => remove.mutate(deleting.id, { onSuccess: closeDelete })}>
          <p>Nobody has this access level, so nobody’s access changes.</p>
        </ConfirmDialog>
      ))}
    </>
  )
}

export default function RolesSettingsPage() {
  const roles = useRoles()
  const [creating, setCreating] = useState(false)

  return (
    <>
      <header className="roles-header">
        <div>
          <h1>Access levels</h1>
          <p className="muted roles-lead">
            An access level decides, page by page, what someone can open: no access, view only, or edit. Make one, such as
            Auditor or Viewer, then give it to members in <Link to="/settings/users" className="settings-inline-link">Users and
            access</Link>. This is separate from their role: members without an access level have normal member access, and
            admins always have full access.
          </p>
        </div>
        {roles.data?.length > 0 && (
          <button type="button" className="button is-primary" onClick={() => setCreating(true)}><Plus {...iconProps} />New access level</button>
        )}
      </header>
      <section className="settings-section" aria-label="Roles">
        <QueryState query={roles} label="roles" skeleton="settings">
          {data => <RoleList roles={data} onNew={() => setCreating(true)} />}
        </QueryState>
      </section>
      {creating && (
        <Dialog label="New access level" className="is-form" onClose={() => setCreating(false)}>
          <RoleForm onClose={() => setCreating(false)} />
        </Dialog>
      )}
    </>
  )
}
