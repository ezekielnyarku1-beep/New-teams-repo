import { useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Folder, UserRound, X } from 'lucide-react'
import Avatar from './Avatar.jsx'
import Dialog from './Dialog.jsx'
import EmptyState from './EmptyState.jsx'
import { People } from './EmptyPictures.jsx'
import Picker from './Picker.jsx'
import PriorityIcon from './PriorityIcon.jsx'
import ProgressRing from './ProgressRing.jsx'
import QueryState from './QueryState.jsx'
import StatusIcon from './StatusIcon.jsx'
import TypeIcon from './TypeIcon.jsx'
import { iconProps } from '../lib/icons.js'
import { priorities, priorityLabel, statuses, statusLabel, typeLabel, types } from '../lib/issueOptions.js'
import { useAssignable, useCan, useCreateIssue, useMe, useProjects, useTeams } from '../lib/queries.js'
import { useShell } from '../lib/shellContext.js'
import './createIssueDialog.css'

// Opened from a project page, the dialog starts in that project and its team, so the new issue shows up there.
function initialTeamKey(teams, defaultTeamKey, project) {
  if (project && teams.some(team => team.key === project.team.key)) return project.team.key
  return teams.some(team => team.key === defaultTeamKey) ? defaultTeamKey : teams[0].key
}

function CreateIssueForm({ teams, projects, defaultTeamKey, cycleId, projectId, parent, assignToMe = false, onClose }) {
  const createIssue = useCreateIssue()
  const { showIssueCreated } = useShell()
  const me = useMe().data
  // Without the Assign permission the server refuses an assignee, so the field is left out.
  const canAssign = useCan('assign')
  const titleRef = useRef(null)
  const [createMore, setCreateMore] = useState(false)
  // A member whose role only shows certain projects has to put each issue in one, or it would vanish from their view.
  const needsProject = Boolean(me?.limitedToProjects)
  const firstProjectOf = teamKey => (needsProject ? projects.find(project => project.team.key === teamKey)?.id ?? '' : '')
  const [fields, setFields] = useState(() => {
    const startProject = projects.find(project => project.id === projectId)
    const teamKey = initialTeamKey(teams, defaultTeamKey, startProject)
    return {
      teamKey,
      projectId: startProject?.id ?? firstProjectOf(teamKey),
      assigneeId: assignToMe && canAssign && me?.id ? me.id : '',
      title: '',
      description: '',
      status: 'TODO',
      priority: 'NO_PRIORITY',
      type: 'TASK',
    }
  })

  const { people } = useAssignable(fields.teamKey)
  const teamProjects = projects.filter(project => project.team.key === fields.teamKey)
  const selectedTeam = teams.find(team => team.key === fields.teamKey)
  const selectedProject = teamProjects.find(project => project.id === fields.projectId)
  const selectedAssignee = people.find(person => person.id === fields.assigneeId)

  const set = name => event => setFields(current => ({ ...current, [name]: event.target.value }))
  const setValue = name => value => setFields(current => ({ ...current, [name]: value }))

  // A project belongs to one team, so switching team drops a project from the old one.
  function setTeam(teamKey) {
    setFields(current => ({
      ...current,
      teamKey,
      projectId: projects.some(project => project.id === current.projectId && project.team.key === teamKey) ? current.projectId : firstProjectOf(teamKey),
    }))
  }

  function submit(event) {
    event?.preventDefault()
    if (!fields.title.trim() || createIssue.isPending) return
    const inCycle = cycleId && fields.teamKey === defaultTeamKey
    const { projectId: chosenProject, assigneeId: chosenAssignee, ...rest } = fields
    const validAssignee = canAssign && chosenAssignee && people.some(person => person.id === chosenAssignee) ? chosenAssignee : ''
    createIssue.mutate({
      ...rest,
      ...(chosenProject && { projectId: chosenProject }),
      ...(inCycle && { cycleId }),
      ...(parent && { parentId: parent.id }),
      ...(validAssignee && { assigneeId: validAssignee }),
    }, {
      onSuccess: created => {
        showIssueCreated(created)
        if (createMore) {
          setFields(current => ({ ...current, title: '', description: '' }))
          titleRef.current?.focus()
        } else {
          onClose()
        }
      },
    })
  }

  function handleKeyDown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      submit()
    }
  }

  const teamOptions = teams.map(team => ({ value: team.key, label: team.name }))
  const statusOptions = statuses.map(status => ({ value: status.value, label: status.label, icon: <StatusIcon status={status.value} /> }))
  const priorityOptions = priorities.map(priority => ({ value: priority.value, label: priority.label, icon: <PriorityIcon priority={priority.value} /> }))
  const typeOptions = types.map(type => ({ value: type.value, label: type.label, icon: <TypeIcon type={type.value} /> }))
  const assigneeOptions = [
    { value: '', label: 'Unassigned', icon: <UserRound size={14} aria-hidden="true" /> },
    ...people.map(person => ({
      value: person.id,
      label: person.id === me?.id ? `${person.name} (you)` : person.name,
      icon: <Avatar name={person.name} />,
    })),
  ]
  const projectOptions = [
    ...(needsProject ? [] : [{ value: '', label: 'No project', icon: <Folder size={14} aria-hidden="true" /> }]),
    ...teamProjects.map(project => ({
      value: project.id,
      label: project.name,
      icon: <ProgressRing done={project.progress.donePercent} inProgress={project.progress.inProgressPercent} size={14} showLabel={false} />,
    })),
  ]

  return (
    <form className="create-issue-form" onSubmit={submit} onKeyDown={handleKeyDown}>
      <div className="create-issue-header">
        <div className="create-issue-context">
          {parent ? (
            <>
              <span className="create-issue-team">{selectedTeam?.name ?? fields.teamKey}</span>
              <ChevronRight size={13} aria-hidden="true" />
              <span>Sub-issue of {parent.identifier}</span>
            </>
          ) : (
            <>
              <Picker
                label={`Team: ${selectedTeam?.name ?? fields.teamKey}`}
                options={teamOptions}
                value={fields.teamKey}
                onChange={setTeam}
                buttonClassName="create-issue-team"
                buttonContent={<><span>{selectedTeam?.name ?? fields.teamKey}</span><ChevronDown size={13} aria-hidden="true" /></>}
              />
              <ChevronRight size={13} aria-hidden="true" />
              <span>New issue</span>
            </>
          )}
        </div>
        <button type="button" className="icon-button create-issue-close" aria-label="Close" onClick={onClose}>
          <X {...iconProps} />
        </button>
      </div>

      <div className="create-issue-body">
        <label htmlFor="create-issue-title" className="visually-hidden">Issue title</label>
        <input
          id="create-issue-title"
          ref={titleRef}
          className="create-issue-title"
          placeholder="Issue title"
          value={fields.title}
          onChange={set('title')}
          maxLength={200}
          required
          autoFocus
          data-autofocus
        />
        <label htmlFor="create-issue-description" className="visually-hidden">Description</label>
        <textarea
          id="create-issue-description"
          className="create-issue-description"
          placeholder="Add description…"
          rows={4}
          maxLength={10000}
          value={fields.description}
          onChange={set('description')}
        />
      </div>

      <div className="create-issue-pills" role="group" aria-label="Issue properties">
        <Picker
          label={`Type: ${typeLabel(fields.type)}`}
          options={typeOptions}
          value={fields.type}
          onChange={setValue('type')}
          buttonClassName="create-issue-pill"
          buttonContent={<><TypeIcon type={fields.type} /><span>{typeLabel(fields.type)}</span></>}
        />
        <Picker
          label={`Status: ${statusLabel(fields.status)}`}
          options={statusOptions}
          value={fields.status}
          onChange={setValue('status')}
          buttonClassName="create-issue-pill"
          buttonContent={<><StatusIcon status={fields.status} /><span>{statusLabel(fields.status)}</span></>}
        />
        <Picker
          label={`Priority: ${priorityLabel(fields.priority)}`}
          options={priorityOptions}
          value={fields.priority}
          onChange={setValue('priority')}
          buttonClassName={fields.priority === 'NO_PRIORITY' ? 'create-issue-pill is-muted' : 'create-issue-pill'}
          buttonContent={<><PriorityIcon priority={fields.priority} /><span>{priorityLabel(fields.priority)}</span></>}
        />
        {canAssign && people.length > 0 && (
          <Picker
            label={selectedAssignee ? `Assignee: ${selectedAssignee.name}` : 'Assignee: Unassigned'}
            options={assigneeOptions}
            value={selectedAssignee ? selectedAssignee.id : ''}
            onChange={setValue('assigneeId')}
            buttonClassName={selectedAssignee ? 'create-issue-pill' : 'create-issue-pill is-muted'}
            buttonContent={selectedAssignee
              ? <><Avatar name={selectedAssignee.name} /><span>{selectedAssignee.name}</span></>
              : <><UserRound size={14} aria-hidden="true" /><span>Assignee</span></>}
          />
        )}
        <Picker
          label={selectedProject ? `Project: ${selectedProject.name}` : 'Project: None'}
          options={projectOptions}
          value={selectedProject ? selectedProject.id : ''}
          onChange={setValue('projectId')}
          buttonClassName={selectedProject ? 'create-issue-pill' : 'create-issue-pill is-muted'}
          buttonContent={selectedProject
            ? <><ProgressRing done={selectedProject.progress.donePercent} inProgress={selectedProject.progress.inProgressPercent} size={14} showLabel={false} /><span>{selectedProject.name}</span></>
            : <><Folder size={14} aria-hidden="true" /><span>Project</span></>}
        />
      </div>

      {createIssue.isError && (
        <p className="inline-error create-issue-error" role="alert">
          The issue was not created: {createIssue.error.message}
        </p>
      )}

      <div className="create-issue-footer">
        <label className="create-issue-more">
          <input type="checkbox" checked={createMore} onChange={event => setCreateMore(event.target.checked)} />
          Create more
        </label>
        <div className="create-issue-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button is-primary" disabled={!fields.title.trim() || createIssue.isPending}>
            {createIssue.isPending ? 'Creating…' : 'Create issue'}
          </button>
        </div>
      </div>
    </form>
  )
}

export default function CreateIssueDialog({ defaultTeamKey, cycleId, projectId, parent, assignToMe, onClose }) {
  const teams = useTeams()
  const projects = useProjects()
  return (
    <Dialog label={parent ? `New sub-issue of ${parent.identifier}` : 'New issue'} className="is-form" onClose={onClose}>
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
                  parent={parent}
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
