import { useState } from 'react'
import { Link } from 'react-router'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import { Search } from '../../components/EmptyPictures.jsx'
import QueryState from '../../components/QueryState.jsx'
import { formatDayOf, formatShortDate } from '../../lib/format.js'
import { useArchived, useProjects, useSetProjectArchived } from '../../lib/queries.js'

function ActiveProjects({ projects }) {
  const setArchived = useSetProjectArchived()
  const [confirming, setConfirming] = useState(null)
  const teams = [...new Map(projects.map(project => [project.team.key, project.team])).values()]
    .sort((a, b) => a.name.localeCompare(b.name))

  function close() {
    setConfirming(null)
    setArchived.reset()
  }

  if (!projects.length) {
    return <EmptyState illustration={Search} title="No active projects" description="Projects created in any team appear here." />
  }

  return (
    <>
      <div className="settings-cards">
        {teams.map(team => (
          <div key={team.key} className="settings-team">
            <h3>{team.name} <span className="muted">{team.key}</span></h3>
            <ul className="settings-card settings-list">
              {projects.filter(project => project.team.key === team.key).map(project => (
                <li key={project.id} className="settings-row">
                  <span className="settings-row-main">
                    <Link to={`/projects/${project.id}`} className="settings-row-title">{project.name}</Link>
                    <span className="settings-description">
                      {project.progress?.issueCount ? `${project.progress.doneCount} of ${project.progress.issueCount} issues done` : 'No issues yet'}
                      {project.targetDate && ` · due ${formatShortDate(project.targetDate)}`}
                    </span>
                  </span>
                  <button type="button" className="button settings-danger" onClick={() => setConfirming(project)}>
                    Archive<span className="visually-hidden"> {project.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {confirming && (
        <ConfirmDialog
          title={`Archive ${confirming.name}?`}
          confirmLabel="Archive project"
          pending={setArchived.isPending}
          error={setArchived.error}
          onClose={close}
          onConfirm={() => setArchived.mutate({ id: confirming.id, archived: true }, { onSuccess: close })}
        >
          <p>It will leave the project lists and pickers. Its issues keep it, and its page still opens.</p>
          <p>You can restore it from this page at any time.</p>
        </ConfirmDialog>
      )}
    </>
  )
}

function ArchivedProjects() {
  const archived = useArchived()
  const setArchived = useSetProjectArchived()
  const projects = archived.data?.projects ?? []
  if (!projects.length) return null

  return (
    <section className="settings-section" aria-labelledby="archived-projects-heading">
      <h2 id="archived-projects-heading">Archived projects <span className="muted">{projects.length}</span></h2>
      {setArchived.isError && <p className="inline-error" role="alert">{setArchived.error.message}</p>}
      <ul className="settings-card settings-list">
        {projects.map(project => (
          <li key={project.id} className="settings-row is-inactive">
            <span className="settings-row-main">
              <Link to={`/projects/${project.id}`} className="settings-row-title">{project.name}</Link>
              <span className="settings-description">{project.team.name} · archived {formatDayOf(project.archivedAt)}</span>
            </span>
            <button type="button" className="button" disabled={setArchived.isPending}
              onClick={() => setArchived.mutate({ id: project.id, archived: false })}>
              Restore<span className="visually-hidden"> {project.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function ProjectsSettingsPage() {
  const projects = useProjects()

  return (
    <>
      <h1>Projects</h1>
      <section className="settings-section" aria-labelledby="projects-heading">
        <h2 id="projects-heading">Active projects</h2>
        <p className="muted">Archive a project when it’s finished or dropped. Nothing is deleted.</p>
        <QueryState query={projects} label="projects" skeleton="settings">
          {data => <ActiveProjects projects={data} />}
        </QueryState>
      </section>
      <ArchivedProjects />
    </>
  )
}
