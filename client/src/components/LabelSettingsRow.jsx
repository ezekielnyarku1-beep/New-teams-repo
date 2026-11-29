import { useState } from 'react'
import ConfirmDialog from './ConfirmDialog.jsx'
import { useDeleteLabel, useUpdateLabel } from '../lib/queries.js'

export default function LabelSettingsRow({ label }) {
  const [name, setName] = useState(label.name)
  const [color, setColor] = useState(label.color)
  const [confirming, setConfirming] = useState(false)
  const update = useUpdateLabel()
  const remove = useDeleteLabel()
  const changed = name.trim() !== label.name || color !== label.color

  function submit(event) {
    event.preventDefault()
    if (name.trim() && changed) update.mutate({ id: label.id, fields: { name: name.trim(), color } })
  }

  function close() {
    setConfirming(false)
    remove.reset()
  }

  return (
    <li>
      <form className="settings-row settings-pair" onSubmit={submit}>
        <div className="settings-row-main">
          <strong>{label.name}</strong>
          <span className="settings-description">Label name and color</span>
        </div>
        <div className="settings-inline">
          <label htmlFor={`label-color-${label.id}`} className="visually-hidden">
            Color of {label.name}
          </label>
          <input id={`label-color-${label.id}`} type="color" className="color-input" value={color} onChange={event => setColor(event.target.value)} />
          <label htmlFor={`label-name-${label.id}`} className="visually-hidden">
            Name of {label.name}
          </label>
          <input
            id={`label-name-${label.id}`}
            className="input settings-row-main"
            value={name}
            maxLength={40}
            onChange={event => setName(event.target.value)}
          />
          <button type="submit" className="button" disabled={!changed || !name.trim() || update.isPending}>
            Save
          </button>
          <button type="button" className="button settings-danger" onClick={() => setConfirming(true)}>
            Delete<span className="visually-hidden"> {label.name}</span>
          </button>
        </div>
      </form>
      {update.isError && <p className="settings-feedback inline-error" role="alert">{update.error.message}</p>}
      {confirming && (
        <ConfirmDialog
          title={`Delete the ${label.name} label?`}
          confirmLabel="Delete label"
          danger
          pending={remove.isPending}
          error={remove.error}
          onClose={close}
          onConfirm={() => remove.mutate(label.id)}
        >
          <p>It will be taken off every issue that has it. The issues themselves won’t change. This can’t be undone.</p>
        </ConfirmDialog>
      )}
    </li>
  )
}
