import { useEffect, useRef, useState } from 'react'

// Hidden from screen readers like the other icons: the status name is always next to it or in the control's label.
export default function StatusIcon({ status }) {
  // Pop only when the status changes to Done while on screen, not for issues that were already done.
  const previous = useRef(status)
  const [justDone, setJustDone] = useState(false)
  useEffect(() => {
    if (status === 'DONE' && previous.current !== 'DONE') setJustDone(true)
    previous.current = status
  }, [status])

  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none"
      className={`status-icon is-${status}${justDone && status === 'DONE' ? ' is-just-done' : ''}`}
      onAnimationEnd={() => setJustDone(false)}>
      <circle cx="8" cy="8" r="6.72" stroke="currentColor" strokeWidth="2.56" />
      {status === 'IN_PROGRESS' && <path d="M8 2.56 A5.44 5.44 0 0 1 8 13.44Z" fill="currentColor" />}
      {/* Three quarters filled: further along than in progress, not yet done. */}
      {status === 'IN_REVIEW' && <path d="M8 2.56 A5.44 5.44 0 1 1 2.56 8 L8 8Z" fill="currentColor" />}
      {status === 'DONE' && <path d="m4.8 8 2.1 2.1 4.3-4.3" stroke="currentColor" strokeWidth="1.4" />}
    </svg>
  )
}
