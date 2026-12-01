export const labelColors = [
  { value: '#6b7385', label: 'Slate' },
  { value: '#e5484d', label: 'Red' },
  { value: '#f76b15', label: 'Orange' },
  { value: '#e5a000', label: 'Amber' },
  { value: '#30a46c', label: 'Green' },
  { value: '#12a594', label: 'Teal' },
  { value: '#3e63dd', label: 'Blue' },
  { value: '#8e4ec6', label: 'Purple' },
  { value: '#e93d82', label: 'Pink' },
]

export default function LabelColorPicker({ id, value, onChange, label = 'Label color' }) {
  const normalized = value.toLowerCase()
  const isPreset = labelColors.some(swatch => swatch.value === normalized)

  return (
    <div className="label-swatches" role="group" aria-label={label}>
      {labelColors.map(swatch => {
        const selected = normalized === swatch.value
        return (
          <button
            key={swatch.value}
            type="button"
            className="label-swatch"
            style={{ '--swatch': swatch.value }}
            aria-label={swatch.label}
            aria-pressed={selected}
            title={swatch.label}
            onClick={() => onChange(swatch.value)}
          />
        )
      })}
      <label className={`label-swatch is-custom${isPreset ? '' : ' is-selected'}`} title="Custom color">
        <span className="visually-hidden">{label} (custom)</span>
        <span className="label-swatch-custom-ring" style={!isPreset ? { background: value } : undefined} aria-hidden="true" />
        <input id={id} type="color" value={value} onChange={event => onChange(event.target.value)} />
      </label>
    </div>
  )
}
