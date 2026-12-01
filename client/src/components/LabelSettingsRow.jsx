import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import ConfirmDialog from './ConfirmDialog.jsx'
import LabelColorPicker from './LabelColorPicker.jsx'
import { iconProps } from '../lib/icons.js'
import { useDeleteLabel, useUpdateLabel } from '../lib/queries.js'

export default function LabelSettingsRow({ label }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(label.name)
  const [color, setColor] = useState(label.color)
  const [confirming, setConfirming] = useState(false)
  const update = useUpdateLabel()
  const remove = useDeleteLabel()
  const changed = name.trim() !== label.name || color.toLowerCase() !== label.color.toLowerCase()

  function startEdit() {
    setName(label.name)
    setColor(label.color)
    update.reset()
    setEditing(true)
  }

  function cancelEdit() {
    setName(label.name)
    setColor(label.color)
    update.reset()
    setEditing(false)
  }

  function submit(event) {
    event.preventDefault()
    if (!name.trim() || !changed || update.isPending) return
    update.mutate({ id: label.id, fields: { name: name.trim(), color } }, {
      onSuccess: () => setEditing(false),
    })
  }

  function closeConfirm() {
    setConfirming(false)
    remove.reset()
  }

  return (
    <li>
      {editing ? (
        <form
          className="label-row-edit"
          onSubmit={submit}
          onKeyDown={event => { if (event.key === 'Escape') cancelEdit() }}
        >
          <div className="label-row-edit-top">
            <span className="label-chip" aria-hidden="true">
              <span className="label-dot" style={{ background: color }} />
              {name.trim() || label.name}
            </span>
            <label htmlFor={`label-name-${label.id}`} className="visually-hidden">
              Name of {label.name}
            </label>
            <input
              id={`label-name-${label.id}`}
              className="input"
              value={name}
              maxLength={40}
              autoFocus
              onChange={event => setName(event.target.value)}
            />
            <div className="label-row-edit-actions">
              <button type="submit" className="button is-primary" disabled={!changed || !name.trim() || update.isPending}>
                {update.isPending ? 'Saving…' : 'Save'}
              </button>
              <button type="button" className="button" disabled={update.isPending} onClick={cancelEdit}>
                Cancel
              </button>
            </div>
          </div>
          <LabelColorPicker
            id={`label-color-${label.id}`}
            label={`Color of ${label.name}`}
            value={color}
            onChange={setColor}
          />
          {update.isError && <p className="inline-error" role="alert">{update.error.message}</p>}
        </form>
      ) : (
        <div className="label-row">
          <div className="label-row-main">
            <span className="label-chip">
              <span className="label-dot" style={{ background: label.color }} aria-hidden="true" />
              {label.name}
            </span>
            <span className="label-row-hex">{label.color.toUpperCase()}</span>
          </div>
          <div className="label-row-actions">
            <button type="button" className="icon-button" aria-label={`Edit ${label.name}`} onClick={startEdit}>
              <Pencil {...iconProps} />
            </button>
            <button
              type="button"
              className="icon-button settings-danger"
              aria-label={`Delete ${label.name}`}
              onClick={() => setConfirming(true)}
            >
              <Trash2 {...iconProps} />
            </button>
          </div>
        </div>
      )}

      {confirming && (
        <ConfirmDialog
          title={`Delete the ${label.name} label?`}
          confirmLabel="Delete label"
          danger
          pending={remove.isPending}
          error={remove.error}
          onClose={closeConfirm}
          onConfirm={() => remove.mutate(label.id)}
        >
          <p>It will be taken off every issue that has it. The issues themselves won’t change. This can’t be undone.</p>
        </ConfirmDialog>
      )}
    </li>
  )
}
