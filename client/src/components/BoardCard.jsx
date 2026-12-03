import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { useDraggable } from '@dnd-kit/core'
import { MoreHorizontal } from 'lucide-react'
import { iconProps } from '../lib/icons.js'
import Avatar from './Avatar.jsx'
import IssueLink from './IssueLink.jsx'
import IssueMarkers from './IssueMarkers.jsx'
import LabelList from './LabelList.jsx'
import PriorityIcon from './PriorityIcon.jsx'
import StatusPicker from './StatusPicker.jsx'
import TypeIcon from './TypeIcon.jsx'
import { formatShortDate } from '../lib/format.js'
import { isOverdue, priorityLabel, typeLabel } from '../lib/issueOptions.js'
import { permissionOffMessages } from '../lib/permissions.js'
import { useCan } from '../lib/queries.js'

export default function BoardCard({ issue, onMenu, onStatusChange }) {
  const canEdit = useCan('edit')
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({ id: issue.identifier, disabled: !canEdit })
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined
  const navigate = useNavigate()
  // A drag can end with a click on the card; that click must not open the issue. Not every drag is followed by a
  // click (a touch long press that opens the menu, a drop outside the card), so only a click right after it is ignored.
  const dragEndedAt = useRef(0)
  useEffect(() => {
    if (!isDragging) return
    return () => { dragEndedAt.current = Date.now() }
  }, [isDragging])
  // A click that closes a menu or popover open elsewhere only closes it; it must not also open this issue. Checked on
  // pointer down, before the outside-click handlers have removed it.
  const dismissing = useRef(false)
  function notePointerDown(event) {
    dismissing.current = Boolean(document.querySelector('.context-menu, .popover-panel:popover-open'))
      && !event.target.closest('.popover-panel, [role="menu"], [role="listbox"]')
  }

  // The whole card opens the issue, not only its title. Buttons and links inside it (status, actions, title) keep
  // their own behaviour, and keyboard users still open it through the title link.
  function openFromCard(event) {
    if (Date.now() - dragEndedAt.current < 400 || dismissing.current) return
    // Clicks inside an open popover (its padding, search label or empty message) belong to the popover, not the card.
    if (event.defaultPrevented || event.button !== 0
      || event.target.closest('a, button, input, label, .popover-panel, [role="menu"], [role="listbox"]')) return
    // On a Mac, Control-click is a right-click (it opens the issue menu), so it must not open the issue as well; only
    // Command opens a new tab there.
    const isMac = /Mac/i.test(navigator.platform)
    if (isMac && event.ctrlKey) return
    const newTab = event.metaKey || (event.ctrlKey && !isMac)
    if (newTab) window.open(`/issue/${issue.identifier}`, '_blank', 'noopener')
    else navigate(`/issue/${issue.identifier}`)
  }

  return (
    <li ref={setNodeRef} style={style} className={`board-card${isDragging ? ' is-dragging' : ''}`}
      onContextMenu={event => onMenu(issue, event)}
      onPointerDownCapture={notePointerDown}
      onClick={openFromCard}
      {...listeners}
    >
      <div className="board-card-top">
        <TypeIcon type={issue.type} />
        <span className="visually-hidden">{typeLabel(issue.type)}</span>
        <span className="issue-row-id">{issue.identifier}</span>
        <PriorityIcon priority={issue.priority} />
        <span className="visually-hidden">{priorityLabel(issue.priority)}</span>
        <button type="button" className="icon-button" aria-label={`Actions for ${issue.identifier}`} aria-haspopup="menu"
          onMouseDown={event => event.stopPropagation()} onTouchStart={event => event.stopPropagation()}
          onClick={event => onMenu(issue, event)}>
          <MoreHorizontal {...iconProps} />
        </button>
      </div>
      <IssueLink identifier={issue.identifier} className="board-card-title">
        {issue.title}
      </IssueLink>
      <div className="board-card-bottom">
        <StatusPicker issue={issue} onChange={status => onStatusChange(issue, status)} disabled={!canEdit} disabledReason={permissionOffMessages.edit} />
        <IssueMarkers issue={issue} />
        <LabelList labels={issue.labels} />
        {issue.dueDate && (
          <span className={isOverdue(issue) ? 'issue-row-date is-overdue' : 'issue-row-date'}>
            {isOverdue(issue) && 'Overdue · '}{formatShortDate(issue.dueDate)}
          </span>
        )}
        {issue.assignee && <Avatar name={issue.assignee.name} />}
      </div>
    </li>
  )
}
