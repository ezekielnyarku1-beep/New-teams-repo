import { Archive, ArchiveRestore, MessageSquareX, Network, Pencil, Plus, ShieldCheck, Tag, Trash2, UserMinus, UserPlus } from 'lucide-react'
import Avatar from '../../components/Avatar.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import { Search } from '../../components/EmptyPictures.jsx'
import QueryState from '../../components/QueryState.jsx'
import { dayHeading, timeAgo } from '../../lib/activityText.js'
import { formatDateTime } from '../../lib/format.js'
import { iconProps } from '../../lib/icons.js'
import { useAuditLog } from '../../lib/queries.js'

const icons = {
  'user.role': ShieldCheck,
  'user.deactivated': UserMinus,
  'user.reactivated': UserPlus,
  'team.created': Plus,
  'team.renamed': Pencil,
  'team.archived': Archive,
  'team.restored': ArchiveRestore,
  'team.member-added': UserPlus,
  'team.member-removed': UserMinus,
  'project.created': Plus,
  'project.archived': Archive,
  'project.restored': ArchiveRestore,
  'label.created': Tag,
  'label.renamed': Tag,
  'label.deleted': Trash2,
  'issue.deleted': Trash2,
  'comment.deleted': MessageSquareX,
  'workspace.renamed': Network,
}
const destructive = new Set(['user.deactivated', 'label.deleted', 'issue.deleted', 'comment.deleted', 'team.archived', 'project.archived'])

function AuditList({ entries }) {
  if (!entries.length) {
    return <EmptyState illustration={Search} title="Nothing recorded yet" description="Changes to people, teams, projects and labels will appear here." />
  }
  const groups = []
  for (const entry of entries) {
    const day = new Date(entry.createdAt).toLocaleDateString('en-CA')
    if (groups.at(-1)?.day !== day) groups.push({ day, entries: [] })
    groups.at(-1).entries.push(entry)
  }

  return groups.map(group => (
    <section key={group.day} className="settings-section" aria-label={dayHeading(group.day)}>
      <h2 className="audit-day">{dayHeading(group.day)}</h2>
      <ol className="settings-card settings-list">
        {group.entries.map(entry => {
          const Icon = icons[entry.action] ?? Pencil
          return (
            <li key={entry.id} className="settings-row audit-row">
              <span className={`audit-icon${destructive.has(entry.action) ? ' is-destructive' : ''}`}><Icon {...iconProps} /></span>
              <span className="settings-row-main">
                <span>{entry.summary}</span>
                <span className="settings-description audit-actor"><Avatar name={entry.actor.name} />{entry.actor.name}</span>
              </span>
              <time className="settings-row-meta muted" dateTime={entry.createdAt} title={formatDateTime(entry.createdAt)}>
                {timeAgo(entry.createdAt)}
              </time>
            </li>
          )
        })}
      </ol>
    </section>
  ))
}

export default function AuditLogPage() {
  const log = useAuditLog()
  return (
    <>
      <div>
        <h1>Audit log</h1>
        <p className="muted settings-lede">Changes to roles, people, teams, projects and labels, deleted issues, and comments removed by admins. Shows the latest 100.</p>
      </div>
      <QueryState query={log} label="the audit log">
        {entries => <AuditList entries={entries} />}
      </QueryState>
    </>
  )
}
