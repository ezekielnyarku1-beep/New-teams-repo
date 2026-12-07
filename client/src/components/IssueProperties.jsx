import ProgressRing from './ProgressRing.jsx'
import Avatar from './Avatar.jsx'
import LabelList from './LabelList.jsx'
import Picker from './Picker.jsx'
import PriorityIcon from './PriorityIcon.jsx'
import StatusPicker from './StatusPicker.jsx'
import TypeIcon from './TypeIcon.jsx'
import { priorities, priorityLabel, typeLabel, types } from '../lib/issueOptions.js'
import { deniedMessage } from '../lib/permissions.js'
import { useAssignable, useCan, useLabels, useProjects } from '../lib/queries.js'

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

export default function IssueProperties({ issue, onSave }) {
  const canEdit = useCan('issue.edit')
  const canAssign = useCan('issue.assign')
  const locked = { disabled: !canEdit, disabledReason: deniedMessage('issue.edit') }
  const { team, people } = useAssignable(issue.team.key)
  const labels = useLabels()
  const projects = useProjects({ team: issue.team.key })
  const loadError = [team, labels, projects].find(query => query.isError)

  const assigneeOptions = [
    { value: noneValue, label: 'No assignee' },
    ...people.map(member => ({ value: member.id, label: member.name, icon: <Avatar name={member.name} /> })),
  ]
  // A member whose role only shows certain projects can't take an issue out of them.
  const projectOptions = [
    { value: noneValue, label: 'No project' },
    ...(projects.data ?? []).map(project => ({ value: project.id, label: project.name, icon: <ProgressRing done={project.progress.donePercent} inProgress={project.progress.inProgressPercent} size={16} showLabel={false} /> })),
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
            disabledReason={canEdit ? deniedMessage('issue.assign') : deniedMessage('issue.edit')}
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
      </dl>
    </>
  )
}
