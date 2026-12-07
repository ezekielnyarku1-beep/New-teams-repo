import EmptyState from '../components/EmptyState.jsx'
import { Activity, Checklist, Folder } from '../components/EmptyPictures.jsx'
import { Link, useSearchParams } from 'react-router'
import { CheckCheck, MessageSquare, SlidersHorizontal } from 'lucide-react'
import IssueLink from '../components/IssueLink.jsx'
import IssueContextMenu from '../components/IssueContextMenu.jsx'
import PriorityIcon from '../components/PriorityIcon.jsx'
import ProgressSummary from '../components/ProgressSummary.jsx'
import ProjectActionLink from '../components/ProjectActionLink.jsx'
import QueryState from '../components/QueryState.jsx'
import StatRing from '../components/StatRing.jsx'
import StatusIcon from '../components/StatusIcon.jsx'
import { describeChange, startOfFeed, timeAgo } from '../lib/activityText.js'
import { closedStatuses, isOverdue, priorities, priorityLabel, statusLabel } from '../lib/issueOptions.js'
import { countOf, formatDateTime, formatShortDate, localDay } from '../lib/format.js'
import { iconProps } from '../lib/icons.js'
import { can } from '../lib/permissions.js'
import { useCan, useIssues, useMe, usePerson, useProjects } from '../lib/queries.js'
import { useShell } from '../lib/shellContext.js'
import { useIssueMenu } from '../lib/useIssueMenu.js'
import './overview.css'

const shownPriorities = 5
const shownActivity = 6

const priorityOrder = Object.fromEntries(priorities.map((priority, index) => [
  priority.value, index === 0 ? priorities.length : index,
]))

const isCompleted = event => event.field === 'status' && event.toValue === 'DONE'
const isComment = event => event.kind === 'commented'

function ActivityActionText({ event }) {
  if (isComment(event)) return <>Commented on <strong>{event.issue.identifier}</strong></>
  const text = describeChange(event, event.issue.identifier)
  const label = text.charAt(0).toUpperCase() + text.slice(1)
  const parts = label.split(event.issue.identifier)
  if (parts.length === 1) return label
  return <>{parts[0]}<strong>{event.issue.identifier}</strong>{parts.slice(1).join(event.issue.identifier)}</>
}

function MyActivitySection({ meId, activity }) {
  return (
    <section aria-labelledby="my-activity-heading">
      <div className="overview-section-heading">
        <h2 id="my-activity-heading">My activity</h2>
        <Link to={`/people/${meId}`}>View all</Link>
      </div>
      <QueryState query={activity} label="your activity" skeleton="activity">
        {data => {
          const recent = data.events.slice(0, shownActivity)
          const total = data.counts?.actions ?? data.events.length
          const completed = data.counts?.completed ?? 0
          const comments = data.counts?.comments ?? 0

          if (!recent.length) {
            return (
              <EmptyState
                illustration={Activity}
                title="No recent activity"
                description="Creating issues, updating them and commenting in the last 14 days will appear here."
                compact
              />
            )
          }

          return (
            <>
              <div className="overview-activity-stats" aria-label="Last 14 days">
                <span className="overview-activity-pill">
                  <StatRing percent={total ? 100 : 0} size={18} strokeWidth={2.5} tone="accent" label={`${total} actions`} />
                  <strong>{countOf(total, 'action')}</strong>
                </span>
                <span className="overview-activity-pill">
                  <StatRing value={completed} total={Math.max(total, 1)} size={18} strokeWidth={2.5} tone="done" label={`${completed} completed`} />
                  <strong>{completed}</strong> completed
                </span>
                <span className="overview-activity-pill">
                  <StatRing value={comments} total={Math.max(total, 1)} size={18} strokeWidth={2.5} tone="todo" label={`${comments} comments`} />
                  <strong>{countOf(comments, 'comment')}</strong>
                </span>
              </div>
              <ul className="overview-activity">
                {recent.map(event => {
                  const Icon = isComment(event) ? MessageSquare : isCompleted(event) ? CheckCheck : SlidersHorizontal
                  return (
                    <li key={event.id}>
                      <IssueLink identifier={event.issue.identifier} className="overview-activity-row">
                        <span className={`overview-activity-icon${isCompleted(event) ? ' is-completed' : ''}`} aria-hidden="true">
                          <Icon {...iconProps} />
                        </span>
                        <span className="overview-activity-text">
                          <span className="overview-activity-summary"><ActivityActionText event={event} /></span>
                          <span className="overview-activity-title">{event.issue.title}</span>
                        </span>
                        <time className="overview-activity-time" dateTime={event.at} title={formatDateTime(event.at)}>
                          {timeAgo(event.at)}
                        </time>
                      </IssueLink>
                    </li>
                  )
                })}
              </ul>
              {data.events.length > shownActivity && (
                <p className="overview-more">
                  <Link to={`/people/${meId}`}>View full 14-day timeline</Link>
                </p>
              )}
            </>
          )
        }}
      </QueryState>
    </section>
  )
}

export default function OverviewPage() {
  const [params, setParams] = useSearchParams()
  const teamView = params.get('scope') === 'team'
  const me = useMe()
  const issues = useIssues(teamView ? {} : { assignee: 'me' })
  const { issue: menuIssue, anchor, openIssueMenu, closeIssueMenu } = useIssueMenu(issues.data)
  const projects = useProjects()
  const isAdmin = useCan('project.manage')
  const { openCreateIssue } = useShell()
  const canSeeActivity = can(me.data, 'activity.view')
  const canCreate = can(me.data, 'issue.create')
  const activity = usePerson(canSeeActivity ? me.data.id : null, startOfFeed(localDay()))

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
                    Number(isOverdue(b)) - Number(isOverdue(a))
                    || priorityOrder[a.priority] - priorityOrder[b.priority]
                    || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')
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
                              <span className={isOverdue(issue) ? 'overview-due is-overdue' : issue.dueDate ? 'overview-due' : 'overview-due is-empty'}>
                                {isOverdue(issue) && 'Overdue · '}{issue.dueDate ? formatShortDate(issue.dueDate) : 'No due date'}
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
            {canSeeActivity && <MyActivitySection meId={me.data.id} activity={activity} />}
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
