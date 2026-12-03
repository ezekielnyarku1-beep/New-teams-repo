import Avatar from './Avatar.jsx'
import { MoreHorizontal } from 'lucide-react'
import { iconProps } from '../lib/icons.js'
import IssueLink from './IssueLink.jsx'
import IssueMarkers, { markersText } from './IssueMarkers.jsx'
import LabelList from './LabelList.jsx'
import PriorityIcon from './PriorityIcon.jsx'
import StatusIcon from './StatusIcon.jsx'
import TypeIcon from './TypeIcon.jsx'
import { formatShortDate } from '../lib/format.js'
import { isOverdue, priorityLabel, statusLabel, typeLabel } from '../lib/issueOptions.js'

// One row of the issue table. On wide screens each cell lines up under the table's column headings (see IssueList);
// on narrow ones the row shrinks to icons. Screen readers hear the whole row as one sentence, so the cells are hidden.
export default function IssueRow({ issue, onMenu }) {
  return (
    <li className="context-link-row">
      <IssueLink
        identifier={issue.identifier}
        onContextMenu={event => onMenu(issue, event)}
        className="issue-row"
        data-issue-row
      >
        <StatusIcon status={issue.status} />
        <span className="issue-row-id">{issue.identifier}</span>
        <span className="issue-row-title">
          <span className="issue-row-title-text">{issue.title}</span>
          <IssueMarkers issue={issue} />
          <LabelList labels={issue.labels} />
        </span>
        <span className="visually-hidden">
          , {typeLabel(issue.type)}, {statusLabel(issue.status)}, {priorityLabel(issue.priority)}
          {issue.assignee && `, assigned to ${issue.assignee.name}`}
          {issue.dueDate && `, due ${formatShortDate(issue.dueDate)}`}
          {isOverdue(issue) && ', overdue'}
          {markersText(issue)}
        </span>
        <span className="issue-cell is-type" aria-hidden="true">
          <TypeIcon type={issue.type} />
          <span className="issue-cell-text">{typeLabel(issue.type)}</span>
        </span>
        <span className="issue-cell is-status" aria-hidden="true">
          <span className="issue-cell-text">{statusLabel(issue.status)}</span>
        </span>
        <span className="issue-cell is-priority" aria-hidden="true">
          <PriorityIcon priority={issue.priority} />
          <span className="issue-cell-text">{priorityLabel(issue.priority)}</span>
        </span>
        <span className="issue-cell is-assignee" aria-hidden="true">
          {issue.assignee ? <Avatar name={issue.assignee.name} /> : <span className="avatar is-empty" />}
          <span className="issue-cell-text">{issue.assignee?.name ?? 'Unassigned'}</span>
        </span>
        <span className={isOverdue(issue) ? 'issue-row-date is-overdue' : 'issue-row-date'} aria-hidden="true">
          {issue.dueDate && formatShortDate(issue.dueDate)}
        </span>
      </IssueLink>
      <button type="button" className="icon-button context-link-button" aria-label={`Actions for ${issue.identifier}`} aria-haspopup="menu" onClick={event => onMenu(issue, event)}>
        <MoreHorizontal {...iconProps} />
      </button>
    </li>
  )
}
