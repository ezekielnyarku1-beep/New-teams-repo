import EmptyState from '../components/EmptyState.jsx'
import { Checklist, Folder } from '../components/EmptyPictures.jsx'
import { Link, useSearchParams } from 'react-router'
import IssueLink from '../components/IssueLink.jsx'
import IssueContextMenu from '../components/IssueContextMenu.jsx'
import PriorityIcon from '../components/PriorityIcon.jsx'
import ProgressSummary from '../components/ProgressSummary.jsx'
import ProjectActionLink from '../components/ProjectActionLink.jsx'
import QueryState from '../components/QueryState.jsx'
import StatusIcon from '../components/StatusIcon.jsx'
import { closedStatuses, priorities, priorityLabel, statusLabel } from '../lib/issueOptions.js'
import { can } from '../lib/permissions.js'
import { useCan, useIssues, useMe, useProjects } from '../lib/queries.js'
import { useShell } from '../lib/shellContext.js'
import { useIssueMenu } from '../lib/useIssueMenu.js'
import './overview.css'

const shownPriorities = 5

const priorityOrder = Object.fromEntries(priorities.map((priority, index) => [
  priority.value, index === 0 ? priorities.length : index,
]))

export default function OverviewPage() {
  const [params, setParams] = useSearchParams()
  const teamView = params.get('scope') === 'team'
  const me = useMe()
  const issues = useIssues(teamView ? {} : { assignee: 'me' })
  const { issue: menuIssue, anchor, openIssueMenu, closeIssueMenu } = useIssueMenu(issues.data)
  const projects = useProjects()
  const isAdmin = useCan('project.manage')
  const { openCreateIssue } = useShell()
  const canCreate = can(me.data, 'issue.create')

  function changeScope(showTeam) {
    if (showTeam === teamView) return
    const next = new URLSearchParams(params)
    if (showTeam) next.set('scope', 'team')
    else next.delete('scope')
    setParams(next)
  }

  return (
    <div className="overview">
      <div className="overview-content">
        <header className="overview-header">
          <h1>Overview</h1>
          <div className="segmented" role="group" aria-label="Work scope">
            <button type="button" aria-pressed={!teamView} onClick={() => changeScope(false)}>My work</button>
            <button type="button" aria-pressed={teamView} onClick={() => changeScope(true)}>Team</button>
          </div>
          {canCreate && <button type="button" className="button is-primary" onClick={() => openCreateIssue()}>New issue</button>}
        </header>
        <div className="overview-columns">
          <div className="overview-main">
            <section aria-labelledby="priorities-heading">
              <div className="overview-section-heading">
                <h2 id="priorities-heading">{teamView ? 'Team priorities' : 'My priorities'}</h2>
                {!teamView && <Link to="/my-issues">View all my issues</Link>}
              </div>
              <QueryState query={issues} label="priorities" skeleton="list">
                {data => {
                  const open = data.filter(issue => !closedStatuses.includes(issue.status))
                  const sorted = [...open].sort((a, b) =>
                    priorityOrder[a.priority] - priorityOrder[b.priority]
                    || a.identifier.localeCompare(b.identifier),
                  ).slice(0, shownPriorities)
                  const hidden = open.length - sorted.length
                  return sorted.length ? (
                    <>
                      <ul className="overview-priorities">
                        {sorted.map(issue => (
                          <li key={issue.id}>
                            <IssueLink identifier={issue.identifier} className="overview-issue" onContextMenu={event => openIssueMenu(issue, event)}>
                              <StatusIcon status={issue.status} />
                              <span className="overview-issue-text">
                                <strong>{issue.title}</strong>
                                <span>
                                  <span className={`overview-priority is-${issue.priority}`}>
                                    <PriorityIcon priority={issue.priority} /> {priorityLabel(issue.priority)}
                                  </span>
                                  {' · '}{issue.identifier} · {statusLabel(issue.status)}{issue.project ? ' · ' + issue.project.name : ''}
                                </span>
                              </span>
                            </IssueLink>
                          </li>
                        ))}
                      </ul>
                      {hidden > 0 && (
                        <p className="overview-more">
                          {teamView
                            ? `Showing the top ${sorted.length} of ${open.length} open issues.`
                            : <Link to="/my-issues">{`View ${hidden} more open ${hidden === 1 ? 'issue' : 'issues'}`}</Link>}
                        </p>
                      )}
                    </>
                  ) : (
                    <EmptyState illustration={Checklist} title="No open priorities" description={teamView ? 'No open issues across your teams.' : 'You have no open assigned issues.'}>
                      {canCreate && <button type="button" className="button is-primary" onClick={() => openCreateIssue()}>New issue</button>}
                      {!teamView && <button type="button" className="button" onClick={() => changeScope(true)}>See team priorities</button>}
                    </EmptyState>
                  )
                }}
              </QueryState>
            </section>
          </div>
          <section aria-labelledby="progress-heading">
            <div className="overview-section-heading">
              <h2 id="progress-heading">Project progress</h2>
              <Link to="/projects">View all</Link>
            </div>
            <QueryState query={projects} label="projects" skeleton="cards">
              {data => {
                // Every project with work left, including new ones with no issues yet (the ring's caption says "No issues yet").
                // Only finished projects, where every issue is done, are left out.
                const active = data.filter(({ progress }) => progress.issueCount === 0 || progress.doneCount < progress.issueCount)
                return active.length ? (
                  <ul className="overview-projects">
                    {active.map(project => (
                      <li key={project.id}>
                        <ProjectActionLink className="overview-project" project={project} canEdit={isAdmin}>
                          <strong>{project.name}</strong>
                          <span className="overview-project-team">{project.team.name}</span>
                          <ProgressSummary progress={project.progress} />
                        </ProjectActionLink>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState illustration={Folder} title="No active projects" description="Projects with work left show their progress here."><Link className="button" to="/projects">Browse projects</Link></EmptyState>
              }}
            </QueryState>
          </section>
        </div>
      </div>
      {menuIssue && (
        <IssueContextMenu key={`${menuIssue.identifier}-${anchor.x}-${anchor.y}`} issue={menuIssue}
          x={anchor.x} y={anchor.y} trigger={anchor.trigger} onClose={closeIssueMenu} />
      )}
    </div>
  )
}
