import { useRef, useState } from 'react'
import { useParams } from 'react-router'
import { CheckCheck, MessageSquare, SlidersHorizontal, CalendarDays, Activity as ActivityIcon } from 'lucide-react'
import Avatar from '../components/Avatar.jsx'
import ActivityIssueLink from '../components/ActivityIssueLink.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { Activity } from '../components/EmptyPictures.jsx'
import PageHeader from '../components/PageHeader.jsx'
import QueryState from '../components/QueryState.jsx'
import StatRing from '../components/StatRing.jsx'
import { dayHeading, describeChange, groupByDay, startOfFeed } from '../lib/activityText.js'
import { countOf, localDay } from '../lib/format.js'
import { iconProps } from '../lib/icons.js'
import { useLiveActivity, useMe, usePerson } from '../lib/queries.js'
import './activity.css'

const issueMark = '\u0000'
const isCompleted = event => event.field === 'status' && event.toValue === 'DONE'
const isComment = event => event.kind === 'commented'
const roleNames = { SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', MEMBER: 'Member' }
// `count` names the server total for each filter, which covers the whole period even past the 500 events sent.
const filters = [
  { id: 'all', label: 'All activity', count: 'actions', matches: () => true },
  { id: 'updates', label: 'Updates', count: 'updates', matches: event => !isComment(event) && !isCompleted(event) },
  { id: 'completed', label: 'Completed', count: 'completed', matches: isCompleted },
  { id: 'comments', label: 'Comments', count: 'comments', matches: isComment },
]

function EventText({ event }) {
  const issue = <ActivityIssueLink issue={event.issue} className="activity-issue">{event.issue.identifier}</ActivityIssueLink>
  if (isComment(event)) return <>Commented on {issue}{event.deleted && ' (comment deleted)'}</>
  const [before, after = ''] = describeChange(event, issueMark).split(issueMark)
  return <>{before.charAt(0).toUpperCase() + before.slice(1)}{issue}{after}</>
}

function ActivityContent({ data, isMe, refreshError, retry, isFetching }) {
  const [filter, setFilter] = useState('all')
  const allActivityButton = useRef(null)
  const selected = filters.find(item => item.id === filter)
  const visible = data.events.filter(selected.matches)
  const days = groupByDay(visible, event => event.at)
  const countFor = item => data.counts?.[item.count] ?? data.events.filter(item.matches).length
  const total = countFor(filters[0])
  const done = countFor(filters[2])
  const comments = countFor(filters[3])
  // The server sends at most the newest 500 events; the totals above still count everything.
  const shownAll = data.events.length >= total
  const teamNames = data.teams.map(team => team.name).join(' · ')

  function showAllActivity() {
    setFilter('all')
    allActivityButton.current?.focus()
  }

  return (
    <>
      <PageHeader title={isMe ? 'My activity' : data.name}
        meta={[roleNames[data.role], teamNames || (isMe ? 'Not in a team yet' : 'No shared teams')].filter(Boolean).join(' · ')} />
      <div className="activity-content">
        <section className="activity-overview" aria-label="Activity summary for the last 14 days">
          <div className="activity-overview-heading">
            <div className="activity-person">
              <Avatar name={data.name} />
              <div>
                <h2>{isMe ? 'Your work, at a glance' : `${data.name}’s activity`}</h2>
                <p>Issues moved forward. Conversations kept going.</p>
              </div>
            </div>
            <span className="activity-period"><CalendarDays {...iconProps} />Last 14 days</span>
          </div>
          <dl className="activity-stats">
            <div className="activity-stat">
              <StatRing percent={total ? 100 : 0} size={40} strokeWidth={4} tone="accent" label={`${total} total actions`} />
              <div><dt><ActivityIcon {...iconProps} />Total actions</dt><dd>{total}</dd></div>
            </div>
            <div className="activity-stat">
              <StatRing value={done} total={Math.max(total, 1)} size={40} strokeWidth={4} tone="done" label={`${done} completed of ${total}`} />
              <div><dt><CheckCheck {...iconProps} />Completed</dt><dd>{done}</dd></div>
            </div>
            <div className="activity-stat">
              <StatRing value={comments} total={Math.max(total, 1)} size={40} strokeWidth={4} tone="todo" label={`${comments} comments of ${total}`} />
              <div><dt><MessageSquare {...iconProps} />Comments</dt><dd>{comments}</dd></div>
            </div>
          </dl>
        </section>

        <section className="activity-history" aria-labelledby="activity-history-title">
          <div className="activity-history-heading">
            <h2 id="activity-history-title">Activity timeline</h2>
            <span className="muted" role="status">
              {shownAll ? countOf(visible.length, 'action') : `Showing the latest ${countOf(data.events.length, 'action')} of ${total}`}
            </span>
          </div>
          <div className="activity-filters" role="group" aria-label="Filter activity">
            {filters.map(item => (
              <button key={item.id} ref={item.id === 'all' ? allActivityButton : undefined} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>
                {item.label}<span>{countFor(item)}</span>
              </button>
            ))}
          </div>
          {refreshError && (
            <div className="activity-refresh-error">
              <p className="inline-error" role="alert">Could not refresh activity. {refreshError.message}</p>
              <button className="button" type="button" onClick={() => retry()} disabled={isFetching}>Try again</button>
            </div>
          )}
          {days.length === 0 ? (
            <EmptyState
              illustration={Activity}
              title={data.events.length === 0 ? 'No activity in the last 14 days' : `No ${selected.label.toLowerCase()} in the last 14 days`}
              description={data.events.length === 0 ? 'Creating issues, changing them and commenting all show up here automatically.' : 'Try another filter to see more of the activity.'}
            >
              {filter !== 'all' && <button type="button" className="button" onClick={showAllActivity}>Show all activity</button>}
            </EmptyState>
          ) : (
            <div className="activity-days">
              {days.map(([day, events]) => (
                <section key={day} className="activity-day" aria-labelledby={`day-${day}`}>
                  <div className="activity-day-heading">
                    <h3 id={`day-${day}`}>{dayHeading(day)}</h3>
                    <span>{countOf(events.length, 'action')}</span>
                  </div>
                  <ol className="activity-feed">
                    {events.map(event => {
                      const Icon = isComment(event) ? MessageSquare : isCompleted(event) ? CheckCheck : SlidersHorizontal
                      return (
                        <li key={event.id} className={`activity-event${isCompleted(event) ? ' is-completed' : ''}`}>
                          <span className="activity-event-marker"><Icon {...iconProps} /></span>
                          <div className="activity-event-content">
                            <div className="activity-event-heading">
                              <p className="activity-text"><EventText event={event} /></p>
                              <time dateTime={event.at} title={new Date(event.at).toLocaleString()}>
                                {new Date(event.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                              </time>
                            </div>
                            <ActivityIssueLink issue={event.issue} className="activity-issue-title">
                              {event.issue.title}{event.issue.deleted && ' (deleted)'}
                            </ActivityIssueLink>
                            {isComment(event) && event.body && <blockquote className="activity-quote">{event.body}</blockquote>}
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                </section>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  )
}

// Uses the existing 14-day feed; filters only affect its presentation.
export default function PersonPage() {
  const { userId } = useParams()
  const me = useMe()
  useLiveActivity()
  // Recomputed each render, so after midnight the next refresh moves the window on by a day.
  const person = usePerson(userId, startOfFeed(localDay()))
  const status = person.error?.status
  const refreshError = person.isRefetchError && (status === undefined || status >= 500) ? person.error : null
  return (
    <div className="activity-page">
      <QueryState query={refreshError ? { data: person.data } : person} label="this person's activity" skeleton="feed">
        {data => <ActivityContent key={userId} data={data} isMe={me.data?.id === userId}
          refreshError={refreshError} retry={person.refetch} isFetching={person.isFetching} />}
      </QueryState>
    </div>
  )
}
