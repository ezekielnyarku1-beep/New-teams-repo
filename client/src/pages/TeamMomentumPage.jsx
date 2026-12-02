import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Activity, ArrowLeft, Check, MessageSquare, Plus } from 'lucide-react'
import Avatar from '../components/Avatar.jsx'
import ContextLink from '../components/ContextLink.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { People } from '../components/EmptyPictures.jsx'
import QueryState from '../components/QueryState.jsx'
import StatRing from '../components/StatRing.jsx'
import { dayHeading, describeChange, groupByDay, startOfToday, timeAgo } from '../lib/activityText.js'
import { countOf, dayMs, formatDateTime } from '../lib/format.js'
import { iconProps } from '../lib/icons.js'
import { useTeamMomentum } from '../lib/queries.js'
import './momentum.css'

const memberLimit = 6
const eventLimit = 10
const issueMarker = '\u0000'
const dateRange = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
const longDay = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' })

// The seven days the counts cover, oldest first, as Dates at local midnight.
const weekDays = since => Array.from({ length: 7 }, (_, index) => new Date(new Date(since).getTime() + index * dayMs))

const dotSize = (value, max) => (value && max ? `${Math.round(6 + (value / max) * 7)}px` : undefined)

function WeekCircleChart({ days, counts }) {
  const max = Math.max(1, ...counts)
  return (
    <div className="momentum-chart-wrap">
      <div className="momentum-chart-head">
        <span>Daily activity</span>
        <span className="muted">7-day pulse</span>
      </div>
      <ol className="momentum-chart" aria-label="Actions per day">
        {counts.map((count, index) => {
          const isToday = index === counts.length - 1
          const label = `${isToday ? 'Today' : longDay.format(days[index])}: ${countOf(count, 'action')}`
          return (
            <li key={index} className={isToday ? 'is-today' : undefined} tabIndex={0} aria-label={label}>
              <span className="momentum-chart-tip" aria-hidden="true">{label}</span>
              <StatRing
                value={count}
                total={max}
                size={46}
                strokeWidth={4.5}
                tone={isToday ? 'done' : 'accent'}
                center={count}
                label={label}
              />
              <span className="momentum-chart-day" aria-hidden="true">{isToday ? 'Today' : weekday.format(days[index])}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function Overview({ days, members, activeCount }) {
  const teamDaily = days.map((_, index) => members.reduce((sum, member) => sum + (member.daily?.[index] ?? 0), 0))
  const actions = members.reduce((sum, member) => sum + member.actionsThisWeek, 0)
  const actionsToday = teamDaily.at(-1) ?? 0
  const done = members.reduce((sum, member) => sum + member.doneThisWeek, 0)
  const doneShare = actions ? Math.round((done / actions) * 100) : 0
  const activeMembers = members.filter(member => member.actionsToday > 0)

  return (
    <section className="momentum-overview" aria-label="This week">
      <dl className="momentum-stats">
        <div className="momentum-stat">
          <StatRing
            value={actionsToday}
            total={Math.max(actions, 1)}
            percent={actions && !actionsToday ? 100 : undefined}
            size={42}
            strokeWidth={4}
            tone="accent"
            label={`${countOf(actions, 'action')} this week, ${actionsToday} today`}
          />
          <div className="momentum-stat-copy">
            <dt>Actions</dt>
            <dd><strong>{actions}</strong><span>{actionsToday} today</span></dd>
          </div>
        </div>
        <div className="momentum-stat">
          <StatRing
            value={done}
            total={Math.max(actions, 1)}
            size={42}
            strokeWidth={4}
            tone="done"
            label={`${done} completed, ${doneShare}% of actions`}
          />
          <div className="momentum-stat-copy">
            <dt>Completed</dt>
            <dd><strong className={done ? 'is-done' : undefined}>{done}</strong><span>{doneShare}% of actions</span></dd>
          </div>
        </div>
        <div className="momentum-stat">
          <StatRing
            value={activeCount}
            total={Math.max(members.length, 1)}
            size={42}
            strokeWidth={4}
            tone="done"
            label={`${activeCount} of ${members.length} members active today`}
          />
          <div className="momentum-stat-copy">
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
        </div>
      </dl>
      <WeekCircleChart days={days} counts={teamDaily} />
    </section>
  )
}

function CircleSpark({ daily, max, name }) {
  return (
    <span className="momentum-spark" role="img" aria-label={`${name}, actions per day this week: ${daily.join(', ')}`}>
      {daily.map((count, index) => {
        const size = dotSize(count, max)
        return (
          <span key={index} className="momentum-spark-slot">
            <span
              className={count ? 'momentum-spark-dot' : 'momentum-spark-dot is-empty'}
              style={size ? { width: size, height: size } : undefined}
            />
          </span>
        )
      })}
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
        <CircleSpark daily={member.daily ?? []} max={max} name={member.name} />
        <span className="momentum-person-metrics">
          <StatRing
            value={member.doneThisWeek}
            total={Math.max(member.actionsThisWeek, 1)}
            size={28}
            strokeWidth={3}
            tone="done"
            label={`${member.doneThisWeek} completed out of ${countOf(member.actionsThisWeek, 'action')}`}
          />
          <span className="momentum-person-counts">
            <span><strong>{member.actionsThisWeek}</strong> {member.actionsThisWeek === 1 ? 'action' : 'actions'}</span>
            <span className={member.doneThisWeek ? 'is-done' : undefined}><strong>{member.doneThisWeek}</strong> done</span>
          </span>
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
        <h2 id="momentum-members">People <span className="muted">{working.length}/{members.length}</span></h2>
        <span>Most recent first</span>
      </header>
      {working.length ? (
        <div className="momentum-card">
          <ul id="momentum-member-list" className="momentum-list" role="list">
            {shown.map(member => <PersonRow key={member.id} member={member} max={max} />)}
          </ul>
        </div>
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
  const groups = groupByDay(shown, event => event.at)

  return (
    <section className="momentum-section" aria-labelledby="momentum-recent">
      <header className="momentum-section-header">
        <h2 id="momentum-recent">Recent activity</h2>
        {events.length > 0 && <span>{countOf(events.length, 'event')}</span>}
      </header>
      {groups.length ? (
        <div id="momentum-event-list" className="momentum-card momentum-timeline">
          {groups.map(([day, dayEvents]) => (
            <div key={day} className="momentum-day">
              <h3>{dayHeading(day)}</h3>
              <ol role="list">
                {dayEvents.map(event => <ActivityItem key={`${event.kind}-${event.id}`} event={event} />)}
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
    <QueryState query={momentum} label="team momentum" skeleton="momentum">
      {data => <Momentum data={data} today={today} key={data.team.key} />}
    </QueryState>
  )
}
