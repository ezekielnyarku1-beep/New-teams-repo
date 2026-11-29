import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Activity, ArrowLeft, Check, MessageSquare, Plus } from 'lucide-react'
import Avatar from '../components/Avatar.jsx'
import ContextLink from '../components/ContextLink.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { People } from '../components/EmptyPictures.jsx'
import QueryState from '../components/QueryState.jsx'
import { dayHeading, describeChange, startOfToday, timeAgo } from '../lib/activityText.js'
import { countOf, formatDateTime } from '../lib/format.js'
import { iconProps } from '../lib/icons.js'
import { useTeamMomentum } from '../lib/queries.js'
import './momentum.css'

const memberLimit = 6
const eventLimit = 10
const issueMarker = '\u0000'
const dayMs = 86400000
const dateRange = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
const longDay = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
const localDay = iso => new Date(iso).toLocaleDateString('en-CA')

// The seven days the counts cover, oldest first, as Dates at local midnight.
const weekDays = since => Array.from({ length: 7 }, (_, index) => new Date(new Date(since).getTime() + index * dayMs))

// Bar height as a share of the tallest bar; a day with nothing still shows a sliver of baseline.
const barHeight = (value, max) => (value && max ? `${Math.max(8, (value / max) * 100)}%` : undefined)

function WeekChart({ days, counts }) {
  const max = Math.max(...counts)
  return (
    <ol className="momentum-chart" aria-label="Updates per day">
      {counts.map((count, index) => {
        const isToday = index === counts.length - 1
        const label = `${isToday ? 'Today' : longDay.format(days[index])}: ${countOf(count, 'update')}`
        return (
          <li key={index} className={isToday ? 'is-today' : undefined} tabIndex={0} aria-label={label}>
            <span className="momentum-chart-tip" aria-hidden="true">{label}</span>
            <span className="momentum-chart-track" aria-hidden="true">
              <span className={`momentum-chart-bar${count ? '' : ' is-empty'}`} style={{ height: barHeight(count, max) }} />
            </span>
            <span className="momentum-chart-day" aria-hidden="true">{isToday ? 'Today' : weekday.format(days[index])}</span>
          </li>
        )
      })}
    </ol>
  )
}

function Overview({ days, members, activeCount }) {
  const teamDaily = days.map((_, index) => members.reduce((sum, member) => sum + (member.daily?.[index] ?? 0), 0))
  const updates = members.reduce((sum, member) => sum + member.actionsThisWeek, 0)
  const done = members.reduce((sum, member) => sum + member.doneThisWeek, 0)
  const activeMembers = members.filter(member => member.actionsToday > 0)

  return (
    <section className="momentum-overview" aria-label="This week">
      <dl className="momentum-stats">
        <div>
          <dt>Updates</dt>
          <dd><strong>{updates}</strong></dd>
        </div>
        <div>
          <dt>Completed</dt>
          <dd><strong className={done ? 'is-done' : undefined}>{done}</strong></dd>
        </div>
        <div>
          <dt>Active today</dt>
          <dd>
            <strong>{activeCount}</strong><span>/ {members.length}</span>
            {activeMembers.length > 0 && (
              <span className="momentum-faces" aria-hidden="true">
                {activeMembers.slice(0, 4).map(member => <Avatar key={member.id} name={member.name} />)}
              </span>
            )}
          </dd>
        </div>
      </dl>
      <WeekChart days={days} counts={teamDaily} />
    </section>
  )
}

function Spark({ daily, max, name }) {
  return (
    <span className="momentum-spark" role="img" aria-label={`${name}, updates per day this week: ${daily.join(', ')}`}>
      {daily.map((count, index) => (
        <span key={index} className={count ? undefined : 'is-empty'} style={{ height: barHeight(count, max) }} />
      ))}
    </span>
  )
}

function PersonRow({ member, max }) {
  const active = member.actionsToday > 0
  return (
    <li>
      <ContextLink to={`/people/${member.id}`} className="momentum-person" name={member.name} openLabel="Open activity">
        <span className={`momentum-avatar${active ? ' is-active' : ''}`}><Avatar name={member.name} /></span>
        <span className="momentum-person-name">
          <strong>{member.name}</strong>
          <span>
            {active ? <span className="momentum-live">Active today</span> : (
              <time dateTime={member.lastActiveAt} title={formatDateTime(member.lastActiveAt)}>Last seen {timeAgo(member.lastActiveAt)}</time>
            )}
          </span>
        </span>
        <Spark daily={member.daily ?? []} max={max} name={member.name} />
        <span className="momentum-person-counts">
          <span><strong>{member.actionsThisWeek}</strong> updates</span>
          <span className={member.doneThisWeek ? 'is-done' : undefined}><strong>{member.doneThisWeek}</strong> done</span>
        </span>
      </ContextLink>
    </li>
  )
}

function Members({ members }) {
  const [expanded, setExpanded] = useState(false)
  const working = members.filter(member => member.actionsThisWeek > 0)
  const quiet = members.filter(member => member.actionsThisWeek === 0)
  const shown = expanded ? working : working.slice(0, memberLimit)
  const max = Math.max(1, ...working.flatMap(member => member.daily ?? []))

  return (
    <section className="momentum-section" aria-labelledby="momentum-members">
      <header className="momentum-section-header">
        <h2 id="momentum-members">People</h2>
        <span>Most recent first</span>
      </header>
      {working.length ? (
        <ul id="momentum-member-list" className="momentum-list" role="list">
          {shown.map(member => <PersonRow key={member.id} member={member} max={max} />)}
        </ul>
      ) : <p className="momentum-message">Nobody has updated an issue in this team in the last 7 days.</p>}
      {working.length > memberLimit && (
        <button type="button" className="momentum-more" aria-expanded={expanded} aria-controls="momentum-member-list"
          onClick={() => setExpanded(value => !value)}>
          {expanded ? 'Show fewer' : `Show all ${working.length} people`}
        </button>
      )}
      {quiet.length > 0 && (
        <div className="momentum-quiet">
          <h3>Quiet this week <span>{quiet.length}</span></h3>
          <ul role="list">
            {quiet.map(member => (
              <li key={member.id}>
                <ContextLink to={`/people/${member.id}`} className="momentum-quiet-person" name={member.name} openLabel="Open activity">
                  <Avatar name={member.name} />
                  <span>{member.name}</span>
                </ContextLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function ActivityItem({ event }) {
  const completed = event.field === 'status' && event.toValue === 'DONE'
  const kind = completed ? 'done' : event.kind
  const Icon = { done: Check, commented: MessageSquare, created: Plus }[kind] ?? Activity
  const { identifier, title } = event.issue
  const sentence = kind === 'commented' ? `commented on ${issueMarker}` : describeChange(event, issueMarker)
  const [before, after] = sentence.split(issueMarker)

  return (
    <li className="momentum-event">
      <span className={`momentum-event-icon is-${kind}`}><Icon {...iconProps} /></span>
      <div className="momentum-event-body">
        <p>
          <strong>{event.memberName}</strong> {before}
          <ContextLink to={`/issue/${identifier}`} name={identifier} openLabel="Open issue">{identifier}</ContextLink>
          {after}
        </p>
        {title && <span className="momentum-event-title">{title}</span>}
      </div>
      <time dateTime={event.at} title={formatDateTime(event.at)}>{timeAgo(event.at)}</time>
    </li>
  )
}

function RecentActivity({ events }) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? events : events.slice(0, eventLimit)
  const groups = []
  for (const event of shown) {
    const day = localDay(event.at)
    if (groups.at(-1)?.day !== day) groups.push({ day, events: [] })
    groups.at(-1).events.push(event)
  }

  return (
    <section className="momentum-section" aria-labelledby="momentum-recent">
      <header className="momentum-section-header">
        <h2 id="momentum-recent">Recent activity</h2>
      </header>
      {groups.length ? (
        <div id="momentum-event-list" className="momentum-timeline">
          {groups.map(group => (
            <div key={group.day} className="momentum-day">
              <h3>{dayHeading(group.day)}</h3>
              <ol role="list">
                {group.events.map(event => <ActivityItem key={`${event.kind}-${event.id}`} event={event} />)}
              </ol>
            </div>
          ))}
        </div>
      ) : <p className="momentum-message">New activity will appear here as the team works on issues.</p>}
      {events.length > eventLimit && (
        <button type="button" className="momentum-more" aria-expanded={expanded} aria-controls="momentum-event-list"
          onClick={() => setExpanded(value => !value)}>
          {expanded ? 'Show less' : 'Show more activity'}
        </button>
      )}
    </section>
  )
}

function Momentum({ data, today }) {
  const { team, since } = data
  const members = [...data.members].sort((a, b) =>
    (b.lastActiveAt ?? '').localeCompare(a.lastActiveAt ?? '') || a.name.localeCompare(b.name),
  )
  const days = weekDays(since ?? today)
  const activeCount = members.filter(member => member.actionsToday > 0).length
  const events = members.flatMap(member => member.recent.map(event => ({ ...event, memberName: member.name })))
    .sort((a, b) => b.at.localeCompare(a.at))

  return (
    <div className="momentum-content">
      <header className="momentum-heading">
        <Link to={`/team/${team.key}`} className="momentum-team">
          <ArrowLeft {...iconProps} />{team.name}
        </Link>
        <div className="momentum-title">
          <h1>Momentum</h1>
          <p>Last 7 days · {dateRange.formatRange(days[0], new Date(today))}</p>
        </div>
      </header>
      {members.length ? (
        <>
          <Overview days={days} members={members} activeCount={activeCount} />
          <div className="momentum-columns">
            <Members members={members} />
            <RecentActivity events={events} />
          </div>
        </>
      ) : (
        <EmptyState illustration={People} heading="h2" title="No team members yet"
          description="Add members under Teams in Settings to see activity here." />
      )}
    </div>
  )
}

export default function TeamMomentumPage() {
  const { teamKey } = useParams()
  const [today] = useState(startOfToday)
  const momentum = useTeamMomentum(teamKey, today)

  return (
    <QueryState query={momentum} label="team momentum">
      {data => <Momentum data={data} today={today} key={data.team.key} />}
    </QueryState>
  )
}
