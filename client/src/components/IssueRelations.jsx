import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link2, Plus, Search, X } from 'lucide-react'
import Avatar from './Avatar.jsx'
import CreateIssueDialog from './CreateIssueDialog.jsx'
import IssueContextMenu from './IssueContextMenu.jsx'
import IssueLink from './IssueLink.jsx'
import PriorityIcon from './PriorityIcon.jsx'
import ProgressRing from './ProgressRing.jsx'
import StatusIcon from './StatusIcon.jsx'
import { iconProps } from '../lib/icons.js'
import { statusLabel } from '../lib/issueOptions.js'
import { fetchIssue, useCan, useIssue, useIssues, useUpdateIssue } from '../lib/queries.js'
import { useCancelPendingMenu, useIssueMenu } from '../lib/useIssueMenu.js'
import { useShell } from '../lib/shellContext.js'
import {
  buildConnectorPaths,
  isClosedSubIssue,
  sliceSubIssues,
  sortSubIssues,
  subIssueProgress,
} from '../lib/subIssues.js'
import './subIssues.css'

// Memoised: a card re-renders only when its own sub-issue, size or ref changes, not when another card is hovered.
const SubIssueCard = memo(function SubIssueCard({ child, compact, onRegister, onHover, onMenu }) {
  const cardRef = useCallback(element => onRegister(child.id, element), [onRegister, child.id])
  const closed = isClosedSubIssue(child.status)
  const className = [
    'subissue-card',
    compact && 'is-compact',
    closed && 'is-closed',
  ].filter(Boolean).join(' ')

  return (
    <IssueLink
      ref={cardRef}
      identifier={child.identifier}
      className={className}
      onMouseEnter={() => onHover(child.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(child.id)}
      onBlur={() => onHover(null)}
      onContextMenu={event => onMenu(child, event)}
    >
      {compact ? (
        <>
          <StatusIcon status={child.status} />
          <span className="subissue-key">{child.identifier}</span>
          <span className="subissue-title">{child.title}</span>
          <span className="subissue-card-right">
            {child.assignee && <Avatar name={child.assignee.name} />}
            <PriorityIcon priority={child.priority ?? 'NO_PRIORITY'} />
          </span>
        </>
      ) : (
        <>
          <div className="subissue-card-top">
            <StatusIcon status={child.status} />
            <span className="subissue-key">{child.identifier}</span>
            <span className="subissue-title">{child.title}</span>
          </div>
          <div className="subissue-card-meta">
            <span>{statusLabel(child.status)}</span>
            <span className="subissue-card-right">
              <PriorityIcon priority={child.priority ?? 'NO_PRIORITY'} />
              {child.assignee && <Avatar name={child.assignee.name} />}
            </span>
          </div>
        </>
      )}
    </IssueLink>
  )
})

function LinkExistingPanel({ issue, childrenIds, onClose }) {
  const [query, setQuery] = useState('')
  const teamIssues = useIssues({ team: issue.team.key })
  const updateIssue = useUpdateIssue()
  const needle = query.trim().toLowerCase()

  const candidates = (teamIssues.data ?? [])
    .filter(item => item.id !== issue.id && item.id !== issue.parent?.id && !childrenIds.has(item.id))
    .filter(item => !needle || `${item.identifier} ${item.title}`.toLowerCase().includes(needle))
    .slice(0, 20)

  function linkIssue(target) {
    updateIssue.mutate(
      { identifier: target.identifier, changes: { parentId: issue.id } },
      { onSuccess: onClose },
    )
  }

  return (
    <div className="subissues-link-panel">
      <div className="subissues-link-search">
        <Search size={14} aria-hidden="true" />
        <label htmlFor={`link-subissue-${issue.id}`} className="visually-hidden">Search issues to link</label>
        <input
          id={`link-subissue-${issue.id}`}
          type="search"
          autoFocus
          placeholder="Search team issues by key or title…"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape') onClose() }}
        />
        <button type="button" className="icon-button" aria-label="Close issue linker" onClick={onClose}>
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      {updateIssue.isError && <p className="inline-error subissues-link-error" role="alert">{updateIssue.error.message}</p>}
      <div className="subissues-link-list">
        {teamIssues.isPending ? (
          <p className="picker-empty">Loading team issues…</p>
        ) : !candidates.length ? (
          <p className="picker-empty">{needle ? `No issues match “${query.trim()}”` : 'No linkable issues in this team'}</p>
        ) : (
          candidates.map(item => (
            <button
              key={item.id}
              type="button"
              className="subissues-link-option"
              disabled={updateIssue.isPending}
              onClick={() => linkIssue(item)}
            >
              <StatusIcon status={item.status} />
              <span className="subissue-key">{item.identifier}</span>
              <span className="subissue-title">{item.title}</span>
            </button>
          ))
        )}
      </div>
    </div>
  )
}

// The lines between the cards and the parent card. It keeps its own state, so redrawing the lines (on every scroll
// frame, as the parent card is sticky) never re-renders the cards themselves. Also used by the project tree map.
// `drawIn` plays the one-time draw-in; pass false for lines that appear later (an opened branch), so it never replays.
// `followScroll` re-measures while scrolling, needed only when one end is sticky. `className` is added to the svg.
// How far a card is shifted by its hover lift. Only a hovered or focused card, or one still sliding back, can be shifted;
// the rest skip reading the computed style, which is the costly part of measuring.
function shiftOf(el) {
  if (!el.matches(':hover, :focus-within') && !el.getAnimations().length) return 0
  return new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 || 0
}

export function ConnectorLines({ diagramRef, parentRef, cardRefs, visibleIds, hoveredId, drawIn = true, followScroll = true, className = '' }) {
  const [paths, setPaths] = useState({ branches: [], trunk: '', stem: '' })
  const [hasDrawn, setHasDrawn] = useState(!drawIn)

  const measure = useCallback(() => {
    const diagram = diagramRef.current
    const parentEl = parentRef.current
    if (!diagram || !parentEl || !visibleIds.length) {
      setPaths({ branches: [], trunk: '', stem: '' })
      return
    }
    const base = diagram.getBoundingClientRect()
    const parentRect = parentEl.getBoundingClientRect()
    const cards = []
    for (const id of visibleIds) {
      const el = cardRefs.current.get(id)
      if (!el) continue
      const rect = el.getBoundingClientRect()
      // A hovered card is shifted 3px right; lines start from where it rests, so they never leave a gap afterwards.
      const shift = shiftOf(el)
      cards.push({ id, right: rect.right - shift - base.left, centerY: rect.top + rect.height / 2 - base.top })
    }
    // The target is measured where it rests (a hovered card is shifted), and the last line runs 3px under its edge,
    // so the join stays closed whether or not the card is hovered.
    const parentShift = shiftOf(parentEl)
    const parentBox = { left: parentRect.left - parentShift - base.left, centerY: parentRect.top + parentRect.height / 2 - base.top, overlap: 3 }
    setPaths(buildConnectorPaths(cards, parentBox))
  }, [diagramRef, parentRef, cardRefs, visibleIds])

  // Redrawn whenever the shown cards change (added, removed, expanded or collapsed)…
  useLayoutEffect(() => {
    measure()
  }, [measure])

  // …and when anything changes size or the page scrolls (the sticky parent card moves), at most once a frame.
  useEffect(() => {
    const diagram = diagramRef.current
    if (!diagram) return undefined
    let frame = 0
    const scheduleMeasure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const observer = new ResizeObserver(scheduleMeasure)
    observer.observe(diagram)
    if (parentRef.current) observer.observe(parentRef.current)
    if (followScroll) window.addEventListener('scroll', scheduleMeasure, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', scheduleMeasure)
    }
  }, [diagramRef, parentRef, measure, followScroll])

  // The draw-in plays once; later changes redraw the lines without animating again.
  useEffect(() => {
    if (hasDrawn || !paths.branches.length) return undefined
    const timer = setTimeout(() => setHasDrawn(true), 1050)
    return () => clearTimeout(timer)
  }, [hasDrawn, paths.branches.length])

  if (!paths.branches.length) return null
  const hoveredRoute = paths.branches.find(branch => branch.id === hoveredId)?.route
  return (
    <svg className={`subissues-svg${!hasDrawn ? ' is-drawing' : ''}${className ? ` ${className}` : ''}`} aria-hidden="true">
      {paths.trunk && <path d={paths.trunk} pathLength={1} className="subissues-line" data-part="trunk" />}
      {paths.branches.map(branch => (
        <path key={branch.id} d={branch.d} pathLength={1} className="subissues-line" data-card={branch.id} />
      ))}
      <path d={paths.stem} pathLength={1} className="subissues-line" data-part="stem" />
      {/* The hovered card's whole way to the parent, traced on top in the accent colour. */}
      {hoveredRoute && (
        <g className="subissues-route">
          <path d={hoveredRoute} className="subissues-line is-active" data-part="route" />
          <path d={paths.stem} className="subissues-line is-active" data-part="route" />
        </g>
      )}
    </svg>
  )
}

export default function IssueRelations({ issue }) {
  const canCreate = useCan('issue.create')
  const canEdit = useCan('issue.edit')
  const [expanded, setExpanded] = useState(false)
  const [hoveredId, setHoveredId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [linking, setLinking] = useState(false)

  const diagramRef = useRef(null)
  const parentRef = useRef(null)
  const cardRefs = useRef(new Map())

  // Right-click on a sub-issue opens the usual issue menu. The cards only carry a summary of each sub-issue, so the
  // full issue is loaded first (from the cache when it is there); the menu appears as soon as it has it. It is read
  // from the query cache, so a change made in the open menu (such as a label toggle) shows in it straight away.
  const shell = useShell()
  const { anchor, openIssueMenu, closeIssueMenu, closeIssueMenuFor } = useIssueMenu()
  const menuQuery = useIssue(anchor?.identifier, { enabled: Boolean(anchor) })
  const menuIssue = anchor && !menuQuery.isPlaceholderData ? menuQuery.data : undefined
  useCancelPendingMenu(anchor, Boolean(menuIssue), closeIssueMenu)
  const menuHandler = useRef(null)
  useEffect(() => {
    menuHandler.current = (child, event) => {
      openIssueMenu(child, event)
      fetchIssue(child.identifier).catch(() => {
        if (closeIssueMenuFor(child.identifier)) shell?.showToast(`Could not load ${child.identifier}. Try again.`)
      })
    }
  })
  const openMenu = useCallback((child, event) => menuHandler.current?.(child, event), [])

  // Stable, so cards that did not change are not re-rendered or re-attached.
  const registerCard = useCallback((id, element) => {
    if (element) cardRefs.current.set(id, element)
    else cardRefs.current.delete(id)
  }, [])

  const children = useMemo(() => issue.children ?? [], [issue.children])
  const sorted = useMemo(() => sortSubIssues(children), [children])
  const { visible, hiddenCount, isCompact, canToggle } = useMemo(() => sliceSubIssues(sorted, expanded), [sorted, expanded])
  const visibleKey = visible.map(child => child.id).join(',')
  const visibleIds = useMemo(() => (visibleKey ? visibleKey.split(',') : []), [visibleKey])
  const progress = useMemo(() => subIssueProgress(children), [children])
  const childrenIds = useMemo(() => new Set(children.map(child => child.id)), [children])

  if (!children.length && !canCreate && !canEdit) return null

  return (
    <section className="issue-section" aria-labelledby={`sub-issues-${issue.id}`}>
      <h3 id={`sub-issues-${issue.id}`} className="subissues-heading">
        Sub-issues
        {children.length > 0 && <span className="subissues-count">{children.length}</span>}
      </h3>

      {children.length > 0 && (
        <div ref={diagramRef} className="subissues-diagram">
          <div className="subissues-list">
            {visible.map(child => (
              <SubIssueCard key={child.id} child={child} compact={isCompact} onRegister={registerCard} onHover={setHoveredId} onMenu={openMenu} />
            ))}
          </div>

          <div className="subissues-parent-wrap">
            <div ref={parentRef} className="subissues-parent">
              <span className="subissues-parent-eyebrow">Parent issue · {issue.identifier}</span>
              <span className="subissues-parent-title">{issue.title}</span>
              <div className="subissues-parent-progress">
                <ProgressRing done={progress.donePercent} size={18} showLabel={false} />
                <span><strong>{progress.done} of {progress.total}</strong> sub-issues done</span>
              </div>
            </div>
          </div>

          <ConnectorLines diagramRef={diagramRef} parentRef={parentRef} cardRefs={cardRefs} visibleIds={visibleIds} hoveredId={hoveredId} />
        </div>
      )}

      {canToggle && (
        <div className="subissues-toggle-row">
          <button
            type="button"
            className="subissues-toggle"
            aria-expanded={expanded}
            // Drawn in small slices, so showing dozens of cards never freezes the page.
            onClick={() => startTransition(() => setExpanded(value => !value))}
          >
            {expanded ? 'Show fewer' : `Show ${hiddenCount} more`}
          </button>
        </div>
      )}

      <div className="subissues-actions">
        {canCreate && (
          <button type="button" className="button" onClick={() => setCreating(true)}>
            <Plus {...iconProps} />
            Add sub-issue
          </button>
        )}
        {canEdit && (
          <button type="button" className="button" onClick={() => setLinking(value => !value)}>
            <Link2 {...iconProps} />
            Link existing
          </button>
        )}
      </div>

      {linking && (
        <LinkExistingPanel
          issue={issue}
          childrenIds={childrenIds}
          onClose={() => setLinking(false)}
        />
      )}

      {menuIssue && (
        <IssueContextMenu key={`${menuIssue.identifier}-${anchor.x}-${anchor.y}`} issue={menuIssue} x={anchor.x} y={anchor.y}
          trigger={anchor.trigger} onClose={closeIssueMenu} />
      )}

      {creating && (
        <CreateIssueDialog
          defaultTeamKey={issue.team.key}
          parent={{ id: issue.id, identifier: issue.identifier, title: issue.title }}
          onClose={() => setCreating(false)}
        />
      )}
    </section>
  )
}
