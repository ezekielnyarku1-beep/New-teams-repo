import Dialog from './Dialog.jsx'
import './contextMenu.css'

// Asks before an admin action. `danger` styles the confirm button red for things that can't be undone.
export default function ConfirmDialog({ title, children, confirmLabel, danger = false, pending = false, error, onConfirm, onClose }) {
  return (
    <Dialog label={title} className="is-form" onClose={onClose}>
      <div className="dialog-form">
        <h2>{title}</h2>
        <div className="muted confirm-body">{children}</div>
        {error && <p className="inline-error" role="alert">{error.message}</p>}
        <div className="dialog-actions">
          <button type="button" className="button" data-autofocus onClick={onClose}>Cancel</button>
          <button type="button" className={`button ${danger ? 'is-danger' : 'is-primary'}`} disabled={pending} onClick={onConfirm}>
            {pending ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
