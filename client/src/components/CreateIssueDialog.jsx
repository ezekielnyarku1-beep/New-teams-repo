import FieldPicker from './FieldPicker.jsx'
import EmptyState from './EmptyState.jsx'
import { People } from './EmptyPictures.jsx'
import { useState } from 'react'
import Dialog from './Dialog.jsx'
import PriorityIcon from './PriorityIcon.jsx'
import StatusIcon from './StatusIcon.jsx'
import QueryState from './QueryState.jsx'
import { priorities, statuses } from '../lib/issueOptions.js'
import { useAssignable, useCreateIssue, useMe, useProjects, useTeams } from '../lib/queries.js'

// Opened from a project page, the dialog starts in that project and its team, so the new issue shows up there.
function initialTeamKey(teams, defaultTeamKey, project) {
  if (project && teams.some(team => team.key === project.team.key)) return project.team.key
  return teams.some(team => team.key === defaultTeamKey) ? defaultTeamKey : teams[0].key
}

function CreateIssueForm({ teams, projects, defaultTeamKey, cycleId, projectId, assignToMe = false, onClose }) {
  const createIssue = useCreateIssue()
  const [fields, setFields] = useState(() => {
    const startProject = projects.find(project => project.id === projectId)
    return {
      teamKey: initialTeamKey(teams, defaultTeamKey, startProject),
      projectId: startProject?.id ?? '',
      title: '',
      description: '',
      status: 'TODO',
      priority: 'NO_PRIORITY',
    }
  })
  const [mine, setMine] = useState(assignToMe)
  const me = useMe().data
  const { people } = useAssignable(fields.teamKey)
  // Only team members can be assigned; an admin can always assign themselves, which adds them to the team.
  const canAssignMe = Boolean(me && people.some(person => person.id === me.id))
  const set = name => event => setFields(current => ({ ...current, [name]: event.target.value }))
  const teamProjects = projects.filter(project => project.team.key === fields.teamKey)

  // A project belongs to one team, so switching team drops a project from the old one.
  function setTeam(event) {
    const teamKey = event.target.value
    setFields(current => ({
      ...current,
      teamKey,
      projectId: projects.some(project => project.id === current.projectId && project.team.key === teamKey) ? current.projectId : '',
    }))
  }

  function submit(event) {
    event.preventDefault()
    if (!fields.title.trim() || createIssue.isPending) return
    const inCycle = cycleId && fields.teamKey === defaultTeamKey
    const { projectId: chosenProject, ...rest } = fields
    createIssue.mutate({
      ...rest,
      ...(chosenProject && { projectId: chosenProject }),
      ...(inCycle && { cycleId }),
      ...(mine && canAssignMe && { assigneeId: me.id }),
    }, { onSuccess: onClose })
  }

  return (
    <form className="dialog-form" onSubmit={submit}>
      <h2>New issue</h2>
      <div className="dialog-form-row">
        <label>
          Team
          <FieldPicker label="Team" className="input" value={fields.teamKey} onChange={setTeam}>
            {teams.map(team => (
              <option key={team.key} value={team.key}>
                {team.name}
              </option>
            ))}
          </FieldPicker>
        </label>
        <label>
          <span className="issue-field-label"><StatusIcon status={fields.status} />Status</span>
          <FieldPicker label="Status" className="input" value={fields.status} onChange={set('status')}>
            {statuses.map(status => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </FieldPicker>
        </label>
        <label>
          <span className="issue-field-label"><PriorityIcon priority={fields.priority} />Priority</span>
          <FieldPicker label="Priority" className="input" value={fields.priority} onChange={set('priority')}>
            {priorities.map(priority => (
              <option key={priority.value} value={priority.value}>
                {priority.label}
              </option>
            ))}
          </FieldPicker>
        </label>
      </div>
      <label>
        Project
        <FieldPicker label="Project" className="input" value={fields.projectId} onChange={set('projectId')}>
          <option value="">No project</option>
          {teamProjects.map(project => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </FieldPicker>
      </label>
      {canAssignMe && (
        <label className="dialog-checkbox">
          <input type="checkbox" checked={mine} onChange={event => setMine(event.target.checked)} />
          Assign to me
        </label>
      )}
      <label>
        Title
        <input className="input" value={fields.title} onChange={set('title')} maxLength={200} required autoFocus data-autofocus />
      </label>
      <label>
        Description
        <textarea className="input" rows={4} maxLength={10000} value={fields.description} onChange={set('description')} />
      </label>
      {createIssue.isError && (
        <p className="inline-error" role="alert">
          The issue was not created: {createIssue.error.message}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="button is-primary" disabled={!fields.title.trim() || createIssue.isPending}>
          {createIssue.isPending ? 'Creating…' : 'Create issue'}
        </button>
      </div>
    </form>
  )
}

export default function CreateIssueDialog({ defaultTeamKey, cycleId, projectId, assignToMe, onClose }) {
  const teams = useTeams()
  const projects = useProjects()
  return (
    <Dialog label="New issue" className="is-form" onClose={onClose}>
      <QueryState query={teams} label="teams" skeleton="form">
        {teamList =>
          teamList.length ? (
            <QueryState query={projects} label="projects" skeleton="form">
              {projectList => (
                <CreateIssueForm
                  teams={teamList}
                  projects={projectList}
                  defaultTeamKey={defaultTeamKey}
                  cycleId={cycleId}
                  projectId={projectId}
                  assignToMe={assignToMe}
                  onClose={onClose}
                />
              )}
            </QueryState>
          ) : (
            <EmptyState illustration={People} title="No teams available" description="Join a team before creating an issue." />
          )}
      </QueryState>
    </Dialog>
  )
}
