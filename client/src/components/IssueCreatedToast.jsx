import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { CircleCheck, X } from 'lucide-react'
import StatusIcon from './StatusIcon.jsx'
import { iconProps } from '../lib/icons.js'
import './issueCreatedToast.css'

const showForMs = 6000

// Confirms a new issue right after it is made, with a link to open it. Stays while the pointer or focus is on it.
//
// While a modal dialog is open (the New issue form with "Create more" ticked), the browser ignores clicks on everything
// outside it. So the toast is placed inside the open dialog and shown as a popover, which keeps it clickable and on top
// of the dialog. `dialogOpen` changes whenever a dialog opens or closes, so the toast moves with it.
export default function IssueCreatedToast({ issue, dialogOpen, onOpen, onDone }) {
  const [paused, setPaused] = useState(false)
  const [container, setContainer] = useState(null)
  const onDoneRef = useRef(onDone)
  useEffect(() => {
    onDoneRef.current = onDone
  })

  useEffect(() => {
    if (paused) return undefined
    const timer = setTimeout(() => onDoneRef.current(), showForMs)
    return () => clearTimeout(timer)
  }, [paused, issue.id])

  // Looked up a frame later, once the dialog has finished opening or closing.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setContainer(document.querySelector('dialog[open]') ?? document.body))
    return () => cancelAnimationFrame(frame)
  }, [dialogOpen])

  if (!container) return null
  return createPortal(
    <div
      ref={element => { if (element?.showPopover && !element.matches(':popover-open')) element.showPopover() }}
      popover="manual"
      className="issue-created-toast"
      role="status"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <CircleCheck {...iconProps} className="issue-created-check" aria-hidden="true" />
      <div className="issue-created-body">
        <strong>Issue created</strong>
        <span className="issue-created-issue">
          <StatusIcon status={issue.status} />
          <span>{issue.identifier} – {issue.title}</span>
        </span>
        <Link to={`/issue/${issue.identifier}`} className="issue-created-link" onClick={onOpen}>
          View issue
        </Link>
      </div>
      <button type="button" className="icon-button issue-created-close" aria-label="Dismiss" onClick={() => onDoneRef.current()}>
        <X {...iconProps} />
      </button>
    </div>,
    container,
  )
}
