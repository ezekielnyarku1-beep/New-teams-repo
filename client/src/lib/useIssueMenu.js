import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'

export function useIssueMenu(issues) {
  const locationKey = useLocation().key
  const [anchor, setAnchor] = useState(null)
  if (anchor && anchor.locationKey !== locationKey) setAnchor(null)
  const closeIssueMenu = useCallback(() => setAnchor(null), [])
  const anchorRef = useRef(anchor)
  useEffect(() => { anchorRef.current = anchor })
  // Closes the menu only if it is still the one for this issue (another one may have been opened since). Returns
  // whether it was still open for it, so a caller does not report a failure the person has already moved on from.
  const closeIssueMenuFor = useCallback(identifier => {
    const stillOpen = anchorRef.current?.identifier === identifier
    setAnchor(current => (current?.identifier === identifier ? null : current))
    return stillOpen
  }, [])
  const issue = anchor && issues?.find(item => item.identifier === anchor.identifier)

  function openIssueMenu(item, event) {
    event.preventDefault()
    const target = event.currentTarget
    const box = target.getBoundingClientRect()
    const trigger = target.contains(document.activeElement) ? document.activeElement : target
    setAnchor({ identifier: item.identifier, x: event.clientX || box.left + 16, y: event.clientY || box.bottom, trigger, locationKey })
  }

  return { openIssueMenu, closeIssueMenu, closeIssueMenuFor, issue, anchor }
}

// For a menu that waits for its issue to load: until it is ready, a click anywhere or Escape cancels it, so it never
// pops up later somewhere the person has already moved on from.
export function useCancelPendingMenu(anchor, ready, cancel) {
  const pending = Boolean(anchor) && !ready
  useEffect(() => {
    if (!pending) return undefined
    const onPointer = () => cancel()
    // Marked as handled, so page-level Escape handlers (such as going back from an issue page) leave it alone.
    const onKey = event => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      cancel()
    }
    // Added after the right-click that opened it has finished, so that click does not cancel it straight away.
    const timer = setTimeout(() => {
      document.addEventListener('pointerdown', onPointer, true)
      document.addEventListener('keydown', onKey, true)
    })
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [pending, cancel])
}
