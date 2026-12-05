import ProgressRing from './ProgressRing.jsx'
import { useState } from 'react'
import Avatar from './Avatar.jsx'
import LabelList from './LabelList.jsx'
import Picker from './Picker.jsx'
import PriorityIcon from './PriorityIcon.jsx'
import StatusPicker from './StatusPicker.jsx'
import TypeIcon from './TypeIcon.jsx'
import { formatDateRange } from '../lib/format.js'
import { priorities, priorityLabel, typeLabel, types } from '../lib/issueOptions.js'
import { permissionOffMessages } from '../lib/permissions.js'
import { useAssignable, useCan, useCycles, useLabels, useMe, useProjects } from '../lib/queries.js'

const priorityOptions = priorities.map(priority => ({ ...priority, icon: <PriorityIcon priority={priority.value} /> }))
const typeOptions = types.map(type => ({ ...type, icon: <TypeIcon type={type.value} /> }))
const noneValue = ''
// How far along the work is. Members set it as they go, and each change shows in their activity.
const progressLabel = value => (value === null || value === undefined ? 'Not set' : `${value}% done`)
const progressOptions = [
  { value: noneValue, label: 'Not set' },
  ...[0, 25, 50, 75, 100].map(value => ({
    value,
    label: `${value}% done`,
    icon: <ProgressRing done={value} size={16} showLabel={false} />,
  })),
]
const cycleName = cycle =>`Cycle ${cycle.number} · ${formatDateRange(cycle.startDate, cycle.endDate)}`

export default function IssueProperties({ issue, onSave }) {
  const [dueDraft, setDueDraft] = useState(null)
  const me = useMe().data
  const canEdit = useCan('edit')
  const canAssign = useCan('assign')
  const locked = { disabled: !canEdit, disabledReason: permissionOffMessages.edit }
  const { team, people } = useAssignable(issue.team.key)
  const labels = useLabels()
  const projects = useProjects({ team: issue.team.key })
  const cyclesOn = Boolean(team.data?.cycleWeeks)
  const cycles = useCycles(issue.team.key, cyclesOn)
  const loadError = [team, labels, projects, cycles].find(query => query.isError)
  const openCycles = cyclesOn ? (cycles.data ?? []).filter(cycle => cycle.state !== 'past').reverse() : []

  const assigneeOptions = [
    { value: noneValue, label: 'No assignee' },
    ...people.map(member => ({ value: member.id, label: member.name, icon: <Avatar name={member.name} /> })),
  ]
  // A member whose role only shows certain projects can't take an issue out of them.
  const projectOptions = [
    ...(me?.limitedToProjects ? [] : [{ value: noneValue, label: 'No project' }]),
    ...(projects.data ?? []).map(project => ({ value: project.id, label: project.name, icon: <ProgressRing done={project.progress.donePercent} inProgress={project.progress.inProgressPercent} size={16} showLabel={false} /> })),
  ]
  const cycleOptions = [
    { value: noneValue, label: 'No cycle' },
    ...openCycles.map(cycle => ({ value: cycle.id, label: cycleName(cycle) })),
  ]
  const labelOptions = (labels.data ?? []).map(label => ({
    value: label.id,
    label: label.name,
    icon: <span className="label-dot" style={{ background: label.color }} aria-hidden="true" />,
  }))

  return (
    <>
      {loadError && (
        <p className="inline-error" role="alert">
          {loadError.error.message}{' '}
          <button type="button" className="link-button" onClick={() => loadError.refetch()}>
            Try again
          </button>
        </p>
      )}
      <dl className="issue-properties">
        <dt>Status</dt>
        <dd>
          <StatusPicker issue={issue} showLabel onChange={status => onSave({ status })} {...locked} />
        </dd>
        <dt>Type</dt>
        <dd>
          <Picker
            label={`Type: ${typeLabel(issue.type)}`}
            options={typeOptions}
            value={issue.type}
            onChange={type => onSave({ type })}
            {...locked}
            buttonClassName="property-button"
            buttonContent={<><TypeIcon type={issue.type} />{typeLabel(issue.type)}</>}
          />
        </dd>
        <dt>Priority</dt>
        <dd>
          <Picker
            label={`Priority: ${priorityLabel(issue.priority)}`}
            options={priorityOptions}
            value={issue.priority}
            onChange={priority => onSave({ priority })}
            {...locked}
            buttonClassName="property-button"
            buttonContent={
              <>
                <PriorityIcon priority={issue.priority} />
                {priorityLabel(issue.priority)}
              </>
            }
          />
        </dd>
        <dt>Progress</dt>
        <dd>
          <Picker
            label={`Progress: ${progressLabel(issue.progress)}`}
            options={progressOptions}
            value={issue.progress ?? noneValue}
            onChange={progress => onSave({ progress: progress === noneValue ? null : progress })}
            {...locked}
            buttonClassName="property-button"
            buttonContent={
              <>
                <ProgressRing done={issue.progress ?? 0} size={16} showLabel={false} />
                {progressLabel(issue.progress)}
              </>
            }
          />
        </dd>
        <dt>Assignee</dt>
        <dd>
          <Picker
            label={`Assignee: ${issue.assignee?.name ?? 'No assignee'}`}
            options={assigneeOptions}
            value={issue.assignee?.id ?? noneValue}
            onChange={assigneeId => onSave({ assigneeId: assigneeId || null })}
            disabled={!canEdit || !canAssign}
            disabledReason={canEdit ? permissionOffMessages.assign : permissionOffMessages.edit}
            buttonClassName="property-button"
            buttonContent={
              <>
                {issue.assignee && <Avatar name={issue.assignee.name} />}
                {issue.assignee?.name ?? 'No assignee'}
              </>
            }
          />
        </dd>
        <dt>Labels</dt>
        <dd>
          <Picker
            label={`Labels: ${issue.labels.map(label => label.name).join(', ') || 'none'}`}
            options={labelOptions}
            value={issue.labels.map(label => label.id)}
            multiple
            onChange={labelIds => onSave({ labelIds })}
            {...locked}
            buttonClassName="property-button"
            buttonContent={issue.labels.length ? <LabelList labels={issue.labels} /> : 'No labels'}
          />
        </dd>
        <dt>Project</dt>
        <dd>
          <Picker
            label={`Project: ${issue.project?.name ?? 'No project'}`}
            options={projectOptions}
            value={issue.project?.id ?? noneValue}
            onChange={projectId => onSave({ projectId: projectId || null })}
            {...locked}
            buttonClassName="property-button"
            buttonContent={<>{projectOptions.find(option => option.value === issue.project?.id)?.icon}{issue.project?.name ?? 'No project'}</>}
          />
        </dd>
        {(openCycles.length > 0 || issue.cycle) && (
          <>
            <dt>Cycle</dt>
            <dd>
              <Picker
                label={`Cycle: ${issue.cycle ? cycleName(issue.cycle) : 'No cycle'}`}
                options={cycleOptions}
                value={issue.cycle?.id ?? noneValue}
                onChange={cycleId => onSave({ cycleId: cycleId || null })}
                {...locked}
                buttonClassName="property-button"
                buttonContent={issue.cycle ? cycleName(issue.cycle) : 'No cycle'}
              />
            </dd>
          </>
        )}
        <dt>
          <label htmlFor={`due-${issue.id}`}>Due date</label>
        </dt>
        <dd>
          <input
            id={`due-${issue.id}`}
            type="date"
            className="input"
            disabled={!canEdit}
            title={canEdit ? undefined : permissionOffMessages.edit}
            value={dueDraft ?? issue.dueDate ?? ''}
            onChange={event => {
              const value = event.target.value
              if (value && value < '1000-01-01') return setDueDraft(value)
              setDueDraft(null)
              if (value !== (issue.dueDate ?? '')) onSave({ dueDate: value || null })
            }}
            onBlur={() => setDueDraft(null)}
          />
        </dd>
      </dl>
    </>
  )
}
