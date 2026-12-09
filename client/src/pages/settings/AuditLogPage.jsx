import { useState } from 'react'
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CheckCheck,
  CirclePlus,
  Download,
  MessageSquare,
  MessageSquareX,
  Network,
  Pencil,
  Plus,
  Search as SearchIcon,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react'
import ActivityIssueLink from '../../components/ActivityIssueLink.jsx'
import Avatar from '../../components/Avatar.jsx'
import ContextLink from '../../components/ContextLink.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import { Search as SearchIllustration } from '../../components/EmptyPictures.jsx'
import FieldPicker from '../../components/FieldPicker.jsx'
import QueryState from '../../components/QueryState.jsx'
import StatRing from '../../components/StatRing.jsx'
import { dayHeading, groupByDay, timeAgo } from '../../lib/activityText.js'
import {
  auditActors,
  auditCategories,
  auditCategoryCounts,
  describeAuditAction,
  exportAuditCsv,
  filterAuditEntries,
  summarizeAuditEntries,
} from '../../lib/auditLog.js'
import { countOf, formatDateTime } from '../../lib/format.js'
import { iconProps } from '../../lib/icons.js'
import { canOpen } from '../../lib/permissions.js'
import { useAuditLog, useCan, useMe } from '../../lib/queries.js'
import './audit.css'

const icons = {
  'issue.created': CirclePlus,
  'issue.updated': SlidersHorizontal,
  'issue.completed': CheckCheck,
  'issue.removed': Trash2,
  'comment.added': MessageSquare,
  'user.role': ShieldCheck,
  'user.permissions': ShieldCheck,
  'user.access-role': ShieldCheck,
  'role.created': ShieldCheck,
  'role.updated': ShieldCheck,
  'role.deleted': ShieldCheck,
  'user.deactivated': UserMinus,
  'user.reactivated': UserPlus,
  'team.created': Plus,
  'team.renamed': Pencil,
  'team.archived': Archive,
  'team.restored': ArchiveRestore,
  'team.member-added': UserPlus,
  'team.member-removed': UserMinus,
  'project.created': Plus,
  'project.updated': Pencil,
  'project.archived': Archive,
  'project.restored': ArchiveRestore,
  'project.deleted': Trash2,
  'label.created': Tag,
  'label.renamed': Tag,
  'label.deleted': Trash2,
  'issue.deleted': Trash2,
  'comment.deleted': MessageSquareX,
  'workspace.renamed': Network,
}

function AuditOverview({ stats }) {
  return (
    <div className="audit-overview" aria-label="Audit summary">
      <div>
        <StatRing percent={stats.total ? 100 : 0} size={36} strokeWidth={3.5} tone="neutral" label={`${stats.total} recorded events`} />
        <div>
          <strong>{stats.total}</strong>
          <span>{stats.total === 1 ? 'recorded event' : 'recorded events'}</span>
        </div>
      </div>
      <div>
        <StatRing value={stats.last24h} total={Math.max(stats.total, 1)} size={36} strokeWidth={3.5} tone="accent" label={`${stats.last24h} of ${stats.total} events in the last 24h`} />
        <div>
          <strong>{stats.last24h}</strong>
          <span>in the last 24h</span>
        </div>
      </div>
      <div>
        <StatRing value={stats.destructive} total={Math.max(stats.total, 1)} size={36} strokeWidth={3.5} tone="danger" label={`${stats.destructive} of ${stats.total} events are destructive`} />
        <div>
          <strong className={stats.destructive > 0 ? 'is-destructive' : undefined}>{stats.destructive}</strong>
          <span>{stats.destructive === 1 ? 'destructive action' : 'destructive actions'}</span>
        </div>
      </div>
    </div>
  )
}

// Issues and people link to their pages only for someone who can open them; an Auditor, who sees only the log,
// gets plain text instead of links to pages they'd be turned away from.
function AuditRow({ entry }) {
  const me = useMe().data
  const opensIssues = canOpen(me, 'work')
  const opensPeople = canOpen(me, 'people')
  const Icon = icons[entry.action] ?? Pencil
  const meta = describeAuditAction(entry.action)
  const toneClass = meta.tone === 'destructive' ? ' is-destructive' : meta.tone === 'positive' ? ' is-positive' : ''

  return (
    <li className="audit-row">
      <span className={`audit-icon${toneClass}`} aria-hidden="true">
        <Icon {...iconProps} />
      </span>
      <div className="audit-main">
        {entry.kind === 'activity' && opensIssues
          ? <ActivityIssueLink issue={entry.issue} className="audit-summary audit-issue-link">{entry.summary}</ActivityIssueLink>
          : <span className="audit-summary">{entry.summary}</span>}
        {entry.action === 'comment.added' && entry.body && <blockquote className="audit-quote">{entry.body}</blockquote>}
        <div className="audit-meta">
          {opensPeople
            ? (
              <ContextLink to={`/people/${entry.actor.id}`} className="audit-actor" name={entry.actor.name} openLabel="Open activity">
                <Avatar name={entry.actor.name} />
                <span>{entry.actor.name}</span>
              </ContextLink>
            )
            : <span className="audit-actor"><Avatar name={entry.actor.name} /><span>{entry.actor.name}</span></span>}
          <span className={`audit-badge${toneClass}`} title={entry.action}>{meta.label}</span>
        </div>
      </div>
      <time className="audit-time" dateTime={entry.createdAt} title={formatDateTime(entry.createdAt)}>
        <span>{timeAgo(entry.createdAt)}</span>
        <span className="audit-time-exact muted">{formatDateTime(entry.createdAt)}</span>
      </time>
    </li>
  )
}

function AuditContent({ entries, filtered, filters, onFiltersChange, onReset }) {
  if (!entries.length) {
    return (
      <EmptyState
        illustration={SearchIllustration}
        title="Nothing recorded yet"
        description="Work on issues, comments, and changes to people, roles, teams, projects and labels will appear here."
      />
    )
  }

  const stats = summarizeAuditEntries(entries)
  const actors = auditActors(entries)
  const counts = auditCategoryCounts(entries)
  const { query, category, actorId, destructiveOnly } = filters
  const hasFilter = Boolean(query.trim()) || category !== 'all' || actorId !== 'all' || destructiveOnly

  return (
    <>
      <AuditOverview stats={stats} />

      <div className="audit-controls">
        <div className="audit-toolbar">
          <label className="audit-search">
            <SearchIcon size={14} aria-hidden="true" />
            <span className="visually-hidden">Search audit log</span>
            <input
              type="search"
              value={query}
              placeholder="Search events or actors…"
              onChange={event => onFiltersChange(current => ({ ...current, query: event.target.value }))}
            />
            {query && (
              <button
                type="button"
                className="audit-clear-search"
                aria-label="Clear search"
                onClick={() => onFiltersChange(current => ({ ...current, query: '' }))}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </label>

          {actors.length > 1 && (
            <FieldPicker
              label="Actor"
              aria-label="Filter by actor"
              className="input audit-actor-picker"
              value={actorId}
              onChange={event => onFiltersChange(current => ({ ...current, actorId: event.target.value }))}
            >
              <option value="all">All actors</option>
              {actors.map(actor => (
                <option key={actor.id} value={actor.id}>{actor.name}</option>
              ))}
            </FieldPicker>
          )}

          <button
            type="button"
            className="audit-tone-toggle"
            aria-pressed={destructiveOnly}
            onClick={() => onFiltersChange(current => ({ ...current, destructiveOnly: !current.destructiveOnly }))}
          >
            <AlertTriangle size={14} aria-hidden="true" />
            Destructive only
          </button>
        </div>

        <div className="audit-tabs" role="group" aria-label="Filter by area">
          {auditCategories.map(item => (
            <button
              key={item.key}
              type="button"
              aria-pressed={category === item.key}
              onClick={() => onFiltersChange(current => ({ ...current, category: item.key }))}
            >
              {item.label}
              <span>{counts[item.key] ?? 0}</span>
            </button>
          ))}
        </div>

        {hasFilter && (
          <div className="audit-results-bar" role="status">
            <span>Showing {countOf(filtered.length, 'event')} of {entries.length}</span>
            <button type="button" className="link-button" onClick={onReset}>Reset filters</button>
          </div>
        )}
      </div>

      {!filtered.length ? (
        <EmptyState
          illustration={SearchIllustration}
          title="No matching events"
          description="Try clearing your search or switching to another filter."
          compact
        >
          <button type="button" className="button" onClick={onReset}>Reset filters</button>
        </EmptyState>
      ) : (
        <div className="audit-days">
          {groupByDay(filtered, entry => entry.createdAt).map(([day, dayEntries]) => (
            <section key={day} className="settings-section" aria-label={dayHeading(day)}>
              <div className="audit-day-head">
                <h2>{dayHeading(day)}</h2>
                <span className="audit-day-count">{countOf(dayEntries.length, 'event')}</span>
              </div>
              <ol className="settings-card audit-card">
                {dayEntries.map(entry => <AuditRow key={entry.id} entry={entry} />)}
              </ol>
            </section>
          ))}
        </div>
      )}
    </>
  )
}

const initialFilters = { query: '', category: 'all', actorId: 'all', destructiveOnly: false }

export default function AuditLogPage() {
  const log = useAuditLog()
  // Admins can read the log; exporting a copy of it is for owners.
  const canExport = useCan('audit.export')
  const [filters, setFilters] = useState(initialFilters)
  const entries = log.data ?? []
  const filtered = filterAuditEntries(entries, filters)

  return (
    <>
      <header className="audit-header">
        <div className="audit-header-copy">
          <h1>Audit log</h1>
          <p className="muted audit-lead">
            Everything people did: work on issues, comments, and changes to roles, people, teams, projects and labels. Shows the latest 300 (issue work from the last 30 days).
          </p>
        </div>
        {canExport && entries.length > 0 && (
          <button
            type="button"
            className="button audit-export"
            disabled={!filtered.length}
            onClick={() => exportAuditCsv(filtered)}
          >
            <Download {...iconProps} />
            Export CSV
          </button>
        )}
      </header>
      <QueryState query={log} label="the audit log" skeleton="audit">
        {data => (
          <AuditContent
            entries={data}
            filtered={filtered}
            filters={filters}
            onFiltersChange={setFilters}
            onReset={() => setFilters(initialFilters)}
          />
        )}
      </QueryState>
    </>
  )
}
