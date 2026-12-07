import { useState } from 'react'
import ProgressSummary from './ProgressSummary.jsx'
import ProjectFormDialog from './ProjectFormDialog.jsx'
import { formatDateWithYear } from '../lib/format.js'
import { useCan } from '../lib/queries.js'

export default function ProjectSummary({ project }) {
  const isAdmin = useCan('project.manage')
  const [editing, setEditing] = useState(false)
  const [start, target] = [project.startDate, project.targetDate].map(date => (date ? formatDateWithYear(date) : 'Not set'))
  return (
    <section className="project-summary" aria-label="Project details">
      {project.description && <p className="project-summary-description">{project.description}</p>}
      <dl>
        <dt>Team</dt>
        <dd>{project.team.name}</dd>
        <dt>Owner</dt>
        <dd>{project.owner?.name ?? 'No owner'}</dd>
        <dt>Dates</dt>
        <dd>
          {start} → {target}
        </dd>
        <dt>Progress</dt>
        <dd>
          <ProgressSummary progress={project.progress} />
        </dd>
      </dl>
      {isAdmin && (
        <button type="button" className="button project-summary-edit" onClick={() => setEditing(true)}>
          Edit project
        </button>
      )}
      {editing && <ProjectFormDialog project={project} onClose={() => setEditing(false)} />}
    </section>
  )
}
