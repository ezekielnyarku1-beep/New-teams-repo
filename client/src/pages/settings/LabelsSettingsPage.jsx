import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import EmptyState from '../../components/EmptyState.jsx'
import { Tag } from '../../components/EmptyPictures.jsx'
import LabelColorPicker, { labelColors } from '../../components/LabelColorPicker.jsx'
import LabelSettingsRow from '../../components/LabelSettingsRow.jsx'
import QueryState from '../../components/QueryState.jsx'
import { iconProps } from '../../lib/icons.js'
import { useCreateLabel, useLabels } from '../../lib/queries.js'
import './labels.css'

const startingColor = labelColors[0].value

function LabelList({ labels }) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const shown = needle ? labels.filter(label => label.name.toLowerCase().includes(needle)) : labels

  if (!labels.length) {
    return <EmptyState illustration={Tag} title="No labels yet" description="Use labels to organize issues across teams." />
  }

  return (
    <section className="settings-section" aria-labelledby="labels-heading">
      <div className="labels-section-head">
        <h2 id="labels-heading">Workspace labels <span className="muted">{labels.length}</span></h2>
        {labels.length > 5 && (
          <label className="labels-search">
            <Search size={14} aria-hidden="true" />
            <span className="visually-hidden">Find a label</span>
            <input type="search" value={query} placeholder="Find a label…" onChange={event => setQuery(event.target.value)} />
          </label>
        )}
      </div>

      {!shown.length ? (
        <p className="muted">No labels match “{query.trim()}”.</p>
      ) : (
        <ul className="settings-card settings-list labels-card">
          {shown.map(label => (
            <LabelSettingsRow key={`${label.id}-${label.name}-${label.color}`} label={label} />
          ))}
        </ul>
      )}
    </section>
  )
}

export default function LabelsSettingsPage() {
  const labels = useLabels()
  const createLabel = useCreateLabel()
  const [name, setName] = useState('')
  const [color, setColor] = useState(startingColor)

  function submit(event) {
    event.preventDefault()
    if (!name.trim() || createLabel.isPending) return
    createLabel.mutate({ name: name.trim(), color }, {
      onSuccess: () => {
        setName('')
        setColor(startingColor)
      },
    })
  }

  return (
    <>
      <header className="labels-header">
        <h1>Labels</h1>
        <p className="muted labels-lead">Organize issues across every team with shared workspace labels.</p>
      </header>

      <section className="settings-section" aria-labelledby="new-label-heading">
        <h2 id="new-label-heading">New label</h2>
        <form className="settings-card labels-card label-create" onSubmit={submit}>
          <div className="label-create-top">
            <label htmlFor="new-label-name" className="visually-hidden">
              Name of the new label
            </label>
            <input
              id="new-label-name"
              className="input label-create-input"
              value={name}
              maxLength={40}
              placeholder="New label name…"
              onChange={event => setName(event.target.value)}
            />
            <button type="submit" className="button is-primary" disabled={!name.trim() || createLabel.isPending}>
              <Plus {...iconProps} />
              {createLabel.isPending ? 'Creating…' : 'Create label'}
            </button>
          </div>
          <div className="label-create-bottom">
            <LabelColorPicker
              id="new-label-color"
              label="Color of the new label"
              value={color}
              onChange={setColor}
            />
            <div className="label-preview" aria-hidden="true">
              <span>Preview</span>
              <span className="label-chip">
                <span className="label-dot" style={{ background: color }} />
                {name.trim() || 'Label name'}
              </span>
            </div>
          </div>
          {createLabel.isError && <p className="inline-error" role="alert">{createLabel.error.message}</p>}
        </form>
      </section>

      <QueryState query={labels} label="labels" skeleton="settings">
        {data => <LabelList labels={data} />}
      </QueryState>
    </>
  )
}
