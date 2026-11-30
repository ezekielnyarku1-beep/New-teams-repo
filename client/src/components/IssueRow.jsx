import Avatar from './Avatar.jsx'
import { MoreHorizontal } from 'lucide-react'
import { iconProps } from '../lib/icons.js'
import IssueLink from './IssueLink.jsx'
import IssueMarkers, { markersText } from './IssueMarkers.jsx'
import LabelList from './LabelList.jsx'
import PriorityIcon from './PriorityIcon.jsx'
import StatusIcon from './StatusIcon.jsx'
import { formatShortDate } from '../lib/format.js'
import { isOverdue, priorityLabel, statusLabel } from '../lib/issueOptions.js'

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
        <span className="issue-row-title">{issue.title}</span>
        <span className="visually-hidden">
          , {statusLabel(issue.status)}, {priorityLabel(issue.priority)}
          {issue.assignee && `, assigned to ${issue.assignee.name}`}
          {issue.dueDate && `, due ${formatShortDate(issue.dueDate)}`}
          {isOverdue(issue) && ', overdue'}
          {markersText(issue)}
        </span>
        <span className="issue-row-meta">
          <IssueMarkers issue={issue} />
          <PriorityIcon priority={issue.priority} />
          <LabelList labels={issue.labels} />
          {issue.assignee ? <Avatar name={issue.assignee.name} /> : <span className="avatar is-empty" aria-hidden="true" />}
          <span className={isOverdue(issue) ? 'issue-row-date is-overdue' : 'issue-row-date'} aria-hidden="true">
            {issue.dueDate && formatShortDate(issue.dueDate)}
          </span>
        </span>
      </IssueLink>
      <button type="button" className="icon-button context-link-button" aria-label={`Actions for ${issue.identifier}`} aria-haspopup="menu" onClick={event => onMenu(issue, event)}>
        <MoreHorizontal {...iconProps} />
      </button>
    </li>
  )
}
