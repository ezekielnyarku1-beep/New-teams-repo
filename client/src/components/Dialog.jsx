import { useEffect, useRef } from 'react'

export default function Dialog({ label, className, onClose, children }) {
  const dialogRef = useRef(null)
  const pressedOnBackdrop = useRef(false)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    dialog.querySelector('[data-autofocus]')?.focus()
    // The browser can close a dialog by itself (Chrome does after repeated Escape presses, for example). Without telling
    // the page, the page would still think it was open, and buttons that open it again would do nothing.
    // The close event arrives a moment after the dialog closed. By then it may already be open again (React mounts
    // everything twice in development), so only a dialog that is still closed counts as closed.
    const closedByBrowser = () => {
      if (!dialog.open) onCloseRef.current()
    }
    dialog.addEventListener('close', closedByBrowser)
    return () => {
      dialog.removeEventListener('close', closedByBrowser)
      dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className={`dialog ${className}`}
      aria-label={label}
      onCancel={event => {
        event.preventDefault()
        onClose()
      }}
      onPointerDown={event => {
        pressedOnBackdrop.current = event.target === dialogRef.current
      }}
      onClick={event => {
        if (event.target === dialogRef.current && pressedOnBackdrop.current) onClose()
      }}
    >
      {children}
    </dialog>
  )
}
