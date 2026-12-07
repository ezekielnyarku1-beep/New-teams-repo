import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { ArrowLeft, ArrowUpRight, CalendarDays, Check, ChevronRight, CircleDot, Copy, Flag, Folder, IterationCcw, Search, Tag, Trash2, UserRound } from 'lucide-react'
import Avatar from './Avatar.jsx'
import Dialog from './Dialog.jsx'
import PriorityIcon from './PriorityIcon.jsx'
import ProgressRing from './ProgressRing.jsx'
import StatusIcon from './StatusIcon.jsx'
import { formatDateRange, formatShortDate, localDay } from '../lib/format.js'
import { iconProps } from '../lib/icons.js'
import { priorities, priorityLabel, statusLabel, statuses } from '../lib/issueOptions.js'
import { can } from '../lib/permissions.js'
import { useAssignable, useCan, useCycles, useDeleteIssue, useLabels, useMe, useProjects, useTeam, useUpdateIssue } from '../lib/queries.js'
import { useShell } from '../lib/shellContext.js'
import './contextMenu.css'

const edgeGap = 8
const searchFrom = 9
const compactMenu = () => window.matchMedia('(max-width: 768px), (pointer: coarse)').matches
const fieldItems = [
  { key: 'status', label: 'Status', icon: CircleDot, hasSubmenu: true },
  { key: 'priority', label: 'Priority', icon: Flag, hasSubmenu: true },
  { key: 'assignee', label: 'Assignee', icon: UserRound, hasSubmenu: true },
  { key: 'labels', label: 'Labels', icon: Tag, hasSubmenu: true },
  { key: 'project', label: 'Project', icon: Folder, hasSubmenu: true },
  { key: 'cycle', label: 'Cycle', icon: IterationCcw, hasSubmenu: true },
  { key: 'dueDate', label: 'Due date', icon: CalendarDays, hasSubmenu: true },
]
const cycleName = cycle => `Cycle ${cycle.number} · ${formatDateRange(cycle.startDate, cycle.endDate)}`
// A date n days from today, in local time, as YYYY-MM-DD.
function dayFromNow(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return localDay(date)
}
const dueChoices = [[0, 'Today'], [1, 'Tomorrow'], [7, 'In a week'], [14, 'In two weeks']]
const pickOtherDate = 'other-date'

function placeOnScreen(element, left, top) {
  const maxLeft = document.documentElement.clientWidth - element.offsetWidth - edgeGap
  const maxTop = document.documentElement.clientHeight - element.offsetHeight - edgeGap
  element.style.left = `${Math.max(edgeGap, Math.min(left, maxLeft))}px`
  element.style.top = `${Math.max(edgeGap, Math.min(top, maxTop))}px`
}

function useSubmenuOptions(issue, key) {
  const { team, people } = useAssignable(issue.team.key)
  const labels = useLabels()
  const projects = useProjects({ team: issue.team.key })
  const cyclesOn = Boolean(team.data?.cycleWeeks)
  const cycles = useCycles(issue.team.key, cyclesOn)
  const openCycles = cyclesOn ? (cycles.data ?? []).filter(cycle => cycle.state !== 'past').reverse() : []
  const labelIds = issue.labels.map(label => label.id)

  const options = {
    status: statuses.map(status => ({
      value: status.value,
      label: status.label,
      icon: <StatusIcon status={status.value} />,
      selected: issue.status === status.value,
    })),
    priority: priorities.map(priority => ({
      value: priority.value,
      label: priority.label,
      icon: <PriorityIcon priority={priority.value} />,
      selected: issue.priority === priority.value,
    })),
    assignee: [
      { value: null, label: 'No assignee', selected: !issue.assignee },
      ...people.map(member => ({
        value: member.id,
        label: member.name,
        icon: <Avatar name={member.name} />,
        selected: issue.assignee?.id === member.id,
      })),
    ],
    labels: (labels.data ?? []).map(label => ({
      value: label.id,
      label: label.name,
      icon: <span className="label-dot" style={{ background: label.color }} aria-hidden="true" />,
      selected: labelIds.includes(label.id),
    })),
    project: [
      // A member whose role only shows certain projects can't take an issue out of them.
      { value: null, label: 'No project', selected: !issue.project },
      ...(projects.data ?? []).map(project => ({
        value: project.id,
        label: project.name,
        icon: <ProgressRing done={project.progress.donePercent} inProgress={project.progress.inProgressPercent} size={16} showLabel={false} />,
        selected: issue.project?.id === project.id,
      })),
    ],
    cycle: [
      { value: null, label: 'No cycle', selected: !issue.cycle },
      ...openCycles.map(cycle => ({ value: cycle.id, label: cycleName(cycle), selected: issue.cycle?.id === cycle.id })),
    ],
    dueDate: [
      ...dueChoices.map(([days, name]) => {
        const value = dayFromNow(days)
        return { value, label: `${name} · ${formatShortDate(value)}`, selected: issue.dueDate === value }
      }),
      { value: pickOtherDate, label: 'Other date…' },
      { value: null, label: 'No due date', selected: !issue.dueDate },
    ],
    copy: [
      { value: 'id', label: 'Copy ID' },
      { value: 'link', label: 'Copy link' },
    ],
  }
  const loading = { assignee: team.isPending, labels: labels.isPending, project: projects.isPending, cycle: cyclesOn && cycles.isPending }
  return { options: key ? options[key] : [], loading: Boolean(loading[key]) }
}

function Submenu({ issue, item, menuRef, anchorIndex, onPick, onBack, onTabOut }) {
  const listId = useId()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(null)
  const panelRef = useRef(null)
  const backRef = useRef(null)
  const searchRef = useRef(null)
  const { options, loading } = useSubmenuOptions(issue, item.key)
  const searchable = options.length >= searchFrom
  const needle = query.trim().toLowerCase()
  const shown = needle ? options.filter(option => option.label.toLowerCase().includes(needle)) : options
  const selectedIndex = shown.findIndex(option => option.selected)
  const current = Math.min(active ?? Math.max(selectedIndex, 0), Math.max(shown.length - 1, 0))

  useLayoutEffect(() => {
    const panel = panelRef.current
    const menu = menuRef.current.getBoundingClientRect()
    if (compactMenu()) {
      placeOnScreen(panel, menu.left, menu.top)
      return
    }
    const row = menuRef.current.children[anchorIndex].getBoundingClientRect()
    const width = panel.offsetWidth
    const right = menu.right + 6
    const flipLeft = right + width + edgeGap > document.documentElement.clientWidth
    panel.dataset.side = flipLeft ? 'left' : 'right'
    placeOnScreen(panel, flipLeft ? menu.left - width - 6 : right, row.top - 5)
  }, [menuRef, anchorIndex, shown.length])

  useLayoutEffect(() => {
    const focusTarget = compactMenu() ? panelRef.current : (searchRef.current ?? panelRef.current)
    focusTarget.focus({ preventScroll: true })
  }, [searchable])

  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: 'nearest' })
  }, [current, listId])

  function handleKey(event) {
    const moves = { ArrowDown: current + 1, ArrowUp: current - 1 }
    const searching = event.target === searchRef.current
    if (event.key === 'Tab') {
      const edge = event.shiftKey
        ? event.target === backRef.current || event.target === panelRef.current
        : event.target === (searchRef.current ?? backRef.current)
      if (!compactMenu() || edge) onTabOut(event)
      return
    }
    if (event.key in moves) {
      event.preventDefault()
      setActive(Math.max(0, Math.min(moves[event.key], shown.length - 1)))
    } else if ((event.key === 'Enter' || (event.key === ' ' && !searching)) && shown[current] && event.target.tagName !== 'BUTTON') {
      event.preventDefault()
      onPick(item.key, shown[current])
    } else if (event.key === 'Escape' || (event.key === 'ArrowLeft' && !searching)) {
      event.preventDefault()
      event.stopPropagation()
      onBack()
    }
  }

  return (
    <div ref={panelRef} className="popover-panel context-menu context-submenu" tabIndex={-1} onKeyDown={handleKey}>
      <button ref={backRef} type="button" className="context-menu-back" onClick={onBack} aria-label={`Back to issue actions from ${item.label.toLowerCase()}`}>
        <ArrowLeft {...iconProps} /><span>{item.label}</span>
      </button>
      {searchable && (
        <label className="picker-search">
          <Search {...iconProps} aria-hidden="true" />
          <input
            ref={searchRef}
            type="text"
            placeholder={`Search ${item.label.toLowerCase()}…`}
            aria-label={`Search ${item.label.toLowerCase()}`}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={event => {
              setQuery(event.target.value)
              setActive(0)
            }}
          />
        </label>
      )}
      {loading ? (
        <p className="picker-empty" role="status">Loading…</p>
      ) : !shown.length ? (
        <p className="picker-empty" role="status">{needle ? `Nothing matches “${query.trim()}”` : 'No options available'}</p>
      ) : (
        <ul id={listId} className="picker" role="menu" aria-label={item.label}>
          {shown.map((option, index) => (
            <li
              key={option.value ?? 'none'}
              id={`${listId}-${index}`}
              role={item.key === 'copy' ? 'menuitem' : item.key === 'labels' ? 'menuitemcheckbox' : 'menuitemradio'}
              aria-checked={item.key === 'copy' ? undefined : Boolean(option.selected)}
              className={index === current ? 'is-active' : undefined}
              onPointerMove={event => { if (event.pointerType === 'mouse') setActive(index) }}
              onClick={() => onPick(item.key, option)}
            >
              {option.icon && <span className="picker-icon">{option.icon}</span>}
              <span className="picker-label">{option.label}</span>
              {item.key !== 'copy' && (
                <span className="picker-check" aria-hidden="true">{option.selected && <Check {...iconProps} />}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function IssueContextMenu({ issue, x, y, trigger, onClose }) {
  const me = useMe()
  const navigate = useNavigate()
  const { showToast } = useShell()
  const update = useUpdateIssue()
  const remove = useDeleteIssue()
  const { identifier } = issue
  const menuId = useId()
  const rootRef = useRef(null)
  const menuRef = useRef(null)
  const [active, setActive] = useState(0)
  const [openKey, setOpenKey] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const canEdit = useCan('issue.edit')
  const canAssign = useCan('issue.assign')
  const mayDelete = useCan('issue.delete')
  // Their own issues with issue.delete; anyone's with content.moderate.
  const canDelete = can(me.data, 'content.moderate') || (mayDelete && issue.creatorId === me.data?.id)
  // Cycle only appears for teams that use cycles (or an issue still in one); the issue page has the same rule.
  const cyclesOn = Boolean(useTeam(issue.team.key).data?.cycleWeeks) || Boolean(issue.cycle)
  const editableFields = canEdit
    ? fieldItems.filter(item => (item.key !== 'assignee' || canAssign) && (item.key !== 'cycle' || cyclesOn))
    : []

  function dismiss() {
    if (confirming) rootRef.current?.querySelector('dialog[open]')?.close()
    onClose()
    trigger?.focus({ preventScroll: true })
  }

  function tabOut(event) {
    event.stopPropagation()
    dismiss()
  }

  // The confirmation shows once the server has saved the change; a failure says so instead.
  function changeIssue(changes, message, close) {
    if (close) dismiss()
    update.mutateAsync({ identifier, changes }).then(
      // Moving to Done gets its own "Nice!" message from useUpdateIssue.
      () => { if (changes.status !== 'DONE') showToast(message) },
      error => showToast(`${identifier} was not changed: ${error.message}`),
    )
  }

  async function copyIssue(kind) {
    dismiss()
    try {
      await navigator.clipboard.writeText(kind === 'id' ? identifier : `${window.location.origin}/issue/${identifier}`)
      showToast(kind === 'id' ? `Copied ${identifier}` : 'Link copied')
    } catch {
      showToast('Your browser did not allow copying.')
    }
  }

  function openIssue() {
    onClose()
    navigate(`/issue/${identifier}`)
  }

  function deleteIssue() {
    onClose()
    remove.mutateAsync(identifier).then(
      () => showToast(`Deleted ${identifier}`),
      error => showToast(`${identifier} was not deleted: ${error.message}`),
    )
  }

  const items = [
    ...editableFields,
    ...(editableFields.length ? [{ key: 'divider-1' }] : []),
    { key: 'copy', label: 'Copy', icon: Copy, hasSubmenu: true },
    { key: 'open', label: 'Open issue', icon: ArrowUpRight, run: openIssue },
    ...(canDelete ? [{ key: 'divider-2' }, { key: 'delete', label: 'Delete…', icon: Trash2, danger: true, run: () => setConfirming(true) }] : []),
  ]
  const choosable = items.map((item, index) => (item.label ? index : null)).filter(index => index !== null)
  const current = Math.min(active, choosable.at(-1))

  useLayoutEffect(() => {
    if (menuRef.current) placeOnScreen(menuRef.current, x, y)
  }, [x, y, confirming])

  useLayoutEffect(() => {
    if (!confirming && !openKey) menuRef.current?.focus({ preventScroll: true })
  }, [confirming, openKey])

  useLayoutEffect(() => {
    menuRef.current?.children[current]?.scrollIntoView({ block: 'nearest' })
  }, [current])

  useEffect(() => {
    if (confirming) return undefined
    const closeOutside = event => {
      if (!(event.target instanceof Node && rootRef.current?.contains(event.target))) onClose()
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    window.addEventListener('scroll', closeOutside, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      window.removeEventListener('scroll', closeOutside, true)
      window.removeEventListener('resize', onClose)
    }
  }, [confirming, onClose])

  function choose(index) {
    const item = items[index]
    setActive(index)
    if (item.hasSubmenu) setOpenKey(prev => (prev === item.key ? null : item.key))
    else item.run()
  }

  function handleMenuKey(event) {
    if (confirming || openKey) return
    const position = choosable.indexOf(current)
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive(choosable[(position + step + choosable.length) % choosable.length])
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      setActive(event.key === 'Home' ? choosable[0] : choosable.at(-1))
    } else if (event.key === 'Enter' || event.key === ' ' || (event.key === 'ArrowRight' && items[current]?.hasSubmenu)) {
      event.preventDefault()
      choose(current)
    } else if (event.key === 'Tab') {
      tabOut(event)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      dismiss()
    }
  }

  function pick(key, option) {
    if (key === 'copy') return copyIssue(option.value)
    if (key === 'labels') {
      const ids = issue.labels.map(label => label.id)
      const next = option.selected ? ids.filter(id => id !== option.value) : [...ids, option.value]
      return changeIssue({ labelIds: next }, `Label ${option.label} ${option.selected ? 'removed' : 'added'}`, false)
    }
    if (option.selected) return dismiss()
    // Any other date is picked on the issue page, which has a full date field.
    if (key === 'dueDate' && option.value === pickOtherDate) return openIssue()
    const changes = {
      status: () => [{ status: option.value }, `Status changed to ${statusLabel(option.value)}`],
      priority: () => [{ priority: option.value }, `Priority changed to ${priorityLabel(option.value)}`],
      assignee: () => [{ assigneeId: option.value }, option.value ? `Assigned to ${option.label}` : 'Assignee removed'],
      project: () => [{ projectId: option.value }, option.value ? `Project changed to ${option.label}` : 'Project removed'],
      cycle: () => [{ cycleId: option.value }, option.value ? `Moved to ${option.label.split(' · ')[0]}` : 'Removed from cycle'],
      dueDate: () => [{ dueDate: option.value }, option.value ? `Due ${formatShortDate(option.value)}` : 'Due date removed'],
    }[key]()
    changeIssue(...changes, true)
  }

  return createPortal(
    <div ref={rootRef} className="context-menu-root" data-submenu-open={Boolean(openKey)} onContextMenu={event => event.preventDefault()}>
      {confirming ? (
        <Dialog label="Delete issue" className="is-form" onClose={dismiss}>
          <div className="dialog-form">
            <h2>Delete this issue?</h2>
            <p className="muted">
              {issue.identifier} {issue.title} will be deleted with its comments and history. This can&apos;t be undone.
            </p>
            <div className="dialog-actions">
              <button type="button" className="button" data-autofocus onClick={dismiss}>
                Cancel
              </button>
              <button type="button" className="button is-danger" onClick={deleteIssue}>
                Delete issue
              </button>
            </div>
          </div>
        </Dialog>
      ) : (
        <ul
          ref={menuRef}
          className="popover-panel context-menu picker"
          role="menu"
          aria-label={`Actions for ${issue.identifier}`}
          aria-activedescendant={`${menuId}-${current}`}
          tabIndex={-1}
          onKeyDown={handleMenuKey}
        >
          {items.map((item, index) =>
            item.label ? (
              <li
                key={item.key}
                id={`${menuId}-${index}`}
                role="menuitem"
                aria-haspopup={item.hasSubmenu ? 'menu' : undefined}
                aria-expanded={item.hasSubmenu ? openKey === item.key : undefined}
                className={[index === current && 'is-active', item.danger && 'is-danger'].filter(Boolean).join(' ') || undefined}
                onPointerMove={event => { if (event.pointerType === 'mouse') setActive(index) }}
                onClick={() => choose(index)}
              >
                <span className="picker-icon"><item.icon {...iconProps} /></span>
                <span className="picker-label">{item.label}</span>
                {item.hasSubmenu && <ChevronRight {...iconProps} className="context-menu-arrow" />}
              </li>
            ) : (
              <li key={item.key} role="separator" className="context-menu-divider" />
            ),
          )}
        </ul>
      )}
      {!confirming && openKey && (
        <Submenu
          key={openKey}
          issue={issue}
          item={items.find(item => item.key === openKey)}
          menuRef={menuRef}
          anchorIndex={items.findIndex(item => item.key === openKey)}
          onPick={pick}
          onBack={() => setOpenKey(null)}
          onTabOut={tabOut}
        />
      )}
    </div>,
    document.body,
  )
}
