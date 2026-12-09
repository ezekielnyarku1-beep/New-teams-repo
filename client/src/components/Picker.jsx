import { useEffect, useId, useRef, useState } from 'react'
import { Check, Search } from 'lucide-react'
import { iconProps } from '../lib/icons.js'
import Popover from './Popover.jsx'

// Long lists (people, projects, labels) get a search box; short ones stay a plain list.
const searchFrom = 9

const textOf = label => (typeof label === 'string' || typeof label === 'number' ? String(label) : '')

function PickerList({ label, options: allOptions, value, multiple, onPick }) {
  const listId = useId()
  const listRef = useRef(null)
  const searchRef = useRef(null)
  const searchable = allOptions.length >= searchFrom
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const options = needle ? allOptions.filter(option => textOf(option.label).toLowerCase().includes(needle)) : allOptions
  const isSelected = option => (multiple ? value.includes(option.value) : option.value === value)
  const selectedIndex = options.findIndex(isSelected)
  const [activeIndex, setActiveIndex] = useState(Math.max(selectedIndex, 0))
  const [usingKeys, setUsingKeys] = useState(false)
  const active = Math.min(activeIndex, Math.max(0, options.length - 1))

  // Options can arrive after the menu opens, so focus moves in once there is a list (or search box) to land on.
  const hasOptions = allOptions.length > 0
  useEffect(() => {
    ;(searchRef.current ?? listRef.current)?.focus({ preventScroll: true })
  }, [hasOptions, searchable])

  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [listId, active])

  function moveWithKeys(event) {
    const moves = { ArrowDown: active + 1, ArrowUp: active - 1 }
    // Home and End move the text cursor in the search box, so they only jump through the list without one.
    if (!searchable) Object.assign(moves, { Home: 0, End: options.length - 1 })
    if (event.key in moves) {
      event.preventDefault()
      setUsingKeys(true)
      setActiveIndex(Math.min(Math.max(moves[event.key], 0), options.length - 1))
    } else if ((event.key === 'Enter' || (event.key === ' ' && !searchable)) && options[active] && !options[active].disabled) {
      event.preventDefault()
      onPick(options[active].value)
    }
  }

  const list = options.length
    ? (
      <ul
        ref={listRef}
        id={`${listId}-list`}
        className={multiple ? 'picker is-multiple' : 'picker'}
        role="listbox"
        tabIndex={searchable ? undefined : -1}
        aria-label={label}
        aria-multiselectable={multiple || undefined}
        aria-activedescendant={searchable ? undefined : `${listId}-${active}`}
        onKeyDown={searchable ? undefined : moveWithKeys}
      >
        {options.map((option, index) => (
          <li
            key={option.value}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={isSelected(option)}
            aria-disabled={option.disabled || undefined}
            className={usingKeys && index === active ? 'is-active' : undefined}
            onPointerMove={event => {
              if (event.pointerType === 'mouse') {
                setUsingKeys(false)
                setActiveIndex(index)
              }
            }}
            // A disabled option stays visible, so people can see it exists, but it can't be picked.
            onClick={event => { event.preventDefault(); if (!option.disabled) onPick(option.value) }}
          >
            {option.icon && <span className="picker-icon">{option.icon}</span>}
            <span className="picker-label">{option.label}</span>
            <span className="picker-check" aria-hidden="true">{isSelected(option) && <Check {...iconProps} />}</span>
          </li>
        ))}
      </ul>
    )
    : <p className="picker-empty" role="status">{needle ? `Nothing matches “${query.trim()}”` : 'No options available'}</p>

  if (!searchable) return list

  return (
    <>
      <label className="picker-search">
        <Search {...iconProps} aria-hidden="true" />
        <input
          ref={searchRef}
          type="text"
          value={query}
          placeholder="Search…"
          aria-label={`Search ${label}`}
          role="combobox"
          aria-expanded="true"
          aria-controls={`${listId}-list`}
          aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={event => { setQuery(event.target.value); setActiveIndex(0); setUsingKeys(true) }}
          onKeyDown={moveWithKeys}
        />
      </label>
      {list}
    </>
  )
}

// readOnly: for someone whose role can't change this value. They see the value as plain text, with no control and no
// "you can't" message, so nothing on the page looks like something they could do.
export default function Picker({ label, options, value, onChange, multiple = false, buttonContent, buttonClassName, triggerProps, readOnly = false }) {
  if (readOnly) return <span className={`${buttonClassName} is-static`}>{buttonContent}</span>
  return (
    <Popover triggerProps={triggerProps} label={label} buttonContent={buttonContent} buttonClassName={buttonClassName} popupRole="listbox">
      {close => (
        <PickerList
          label={label}
          options={options}
          value={value}
          multiple={multiple}
          onPick={picked => {
            if (multiple) {
              onChange(value.includes(picked) ? value.filter(item => item !== picked) : [...value, picked])
            } else {
              if (picked !== value) onChange(picked)
              close()
            }
          }}
        />
      )}
    </Popover>
  )
}
