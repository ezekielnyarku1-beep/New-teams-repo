import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import Avatar from './Avatar.jsx'
import EmptyState from './EmptyState.jsx'
import { Folder } from './EmptyPictures.jsx'
import IssueContextMenu from './IssueContextMenu.jsx'
import IssueLink from './IssueLink.jsx'
import { ConnectorLines } from './IssueRelations.jsx'
import ProgressRing from './ProgressRing.jsx'
import StatusIcon from './StatusIcon.jsx'
import { formatDateWithYear } from '../lib/format.js'
import { iconProps } from '../lib/icons.js'
import { statusLabel } from '../lib/issueOptions.js'
import { fetchIssue, useCan, useIssue } from '../lib/queries.js'
import { isClosedSubIssue, sliceSubIssues, sortSubIssues, subIssueProgress } from '../lib/subIssues.js'
import { useCancelPendingMenu, useIssueMenu } from '../lib/useIssueMenu.js'
import { useShell } from '../lib/shellContext.js'
import './projectTree.css'

const cardClass = (base, issue, ...extra) => [base, isClosedSubIssue(issue.status) && 'is-closed', ...extra].filter(Boolean).join(' ')
const subCount = issue => issue.subIssues?.total ?? issue.subIssueCount ?? 0
const groupId = id => `tree-group-${id}`

// Placeholder cards while the issues load, in the tree's own layout.
export function TreeSkeleton({ label }) {
  return (
    <div className="project-tree tree-skeleton" role="status" aria-label={label}>
      <div className="tree-issues">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="tree-row">
            <div className="tree-issue"><span className="skeleton skeleton-line tree-skeleton-line" style={{ width: `${60 - index * 6}%` }} /></div>
          </div>
        ))}
      </div>
      <div className="tree-project-wrap"><div className="tree-project"><span className="skeleton skeleton-line" /><span className="skeleton skeleton-line" /></div></div>
    </div>
  )
}

// The parts every tree item shares: tree roles for screen readers, and the data the arrow keys move by.
const itemProps = ({ issue, level, parentId, expandable, open }) => ({
  role: 'treeitem',
  'aria-level': level,
  ...(expandable && { 'aria-expanded': open, 'aria-owns': open ? groupId(issue.id) : undefined }),
  'data-tree-item': '',
  'data-id': issue.id,
  'data-parent': parentId ?? '',
})

// A sub-issue (any level below the project's issues). With sub-issues of its own, clicking opens or closes them
// (shown indented under it) and a small arrow opens the full page; without, the card opens the full page.
const SubIssueItem = memo(function SubIssueItem({ issue, level, parentId, lineId, topId, register, openIds, onToggle, onHover, onMenu }) {
  const ref = useCallback(element => register?.(issue.id, element), [register, issue.id])
  const count = subCount(issue)
  const open = openIds.has(issue.id)
  const hover = {
    onMouseEnter: () => onHover({ id: lineId, parentId: topId }),
    onMouseLeave: () => onHover(null),
    onFocus: () => onHover({ id: lineId, parentId: topId }),
    onBlur: () => onHover(null),
    onContextMenu: event => onMenu(issue, event),
  }
  const content = (
    <>
      <StatusIcon status={issue.status} />
      <span className="tree-key">{issue.identifier}</span>
      <span className="tree-title">{issue.title}</span>
    </>
  )
  return (
    <div className="tree-sub-item">
      <div ref={ref} className={cardClass('tree-sub', issue, open && 'is-open')} {...hover}>
        {count > 0 ? (
          <>
            <button type="button" className="tree-sub-main" onClick={() => onToggle(issue.id)} {...itemProps({ issue, level, parentId, expandable: true, open })}>
              {content}
              <span className="tree-count" aria-label={`${count} sub-issues`}>{count}<ChevronRight {...iconProps} size={14} className="tree-chevron" /></span>
            </button>
            <IssueLink identifier={issue.identifier} className="icon-button tree-open" aria-label={`Open ${issue.identifier}`} title="Open issue" tabIndex={-1}>
              <ArrowUpRight {...iconProps} size={14} />
            </IssueLink>
          </>
        ) : (
          <IssueLink identifier={issue.identifier} className="tree-sub-main" {...itemProps({ issue, level, parentId })}>{content}</IssueLink>
        )}
      </div>
      {open && (
        <SubIssueGroup parent={issue} level={level + 1} lineId={lineId} topId={topId} openIds={openIds} onToggle={onToggle} onHover={onHover} onMenu={onMenu} nested />
      )}
    </div>
  )
})

// An issue's sub-issues, loaded when it is opened (with the existing single-issue query), so the page never needs
// every issue in the team. Sub-issues from any team show, as the issue itself lists them.
function SubIssueGroup({ parent, level, lineId, topId, register, openIds, onToggle, onHover, onMenu, nested = false, onLoaded }) {
  const detail = useIssue(parent.identifier)
  const children = useMemo(() => sortSubIssues(detail.data?.children ?? []), [detail.data?.children])
  const loaded = Boolean(detail.data?.children)
  const key = children.map(child => child.id).join(',')
  useEffect(() => {
    if (loaded) onLoaded?.(key)
  }, [loaded, key, onLoaded])

  return (
    <div id={groupId(parent.id)} role="group" className={nested ? 'tree-subs is-nested' : 'tree-subs'} aria-label={`Sub-issues of ${parent.identifier}`}>
      {detail.isError && !detail.data ? (
        <p className="tree-note" role="alert">
          Sub-issues could not load.{' '}
          <button type="button" className="link-button" onClick={() => detail.refetch()}>Try again</button>
        </p>
      ) : !loaded ? (
        Array.from({ length: Math.min(subCount(parent) || 2, 4) }, (_, index) => (
          <div key={index} className="tree-sub is-loading" aria-hidden="true"><span className="skeleton skeleton-line" /></div>
        ))
      ) : (
        children.map(child => (
          <SubIssueItem key={child.id} issue={child} level={level} parentId={parent.id} lineId={nested ? lineId : child.id} topId={topId}
            register={nested ? undefined : register} openIds={openIds} onToggle={onToggle} onHover={onHover} onMenu={onMenu} />
        ))
      )}
    </div>
  )
}

// A project issue. With sub-issues, clicking opens or closes its branch and a small arrow opens the full page;
// without, the whole card opens the full page.
const IssueCard = memo(function IssueCard({ issue, compact, open, onRegister, onToggle, onHover, onMenu }) {
  const ref = useCallback(element => onRegister(issue.id, element), [onRegister, issue.id])
  const count = subCount(issue)
  const hover = {
    onMouseEnter: () => onHover({ id: issue.id }),
    onMouseLeave: () => onHover(null),
    onFocus: () => onHover({ id: issue.id }),
    onBlur: () => onHover(null),
    onContextMenu: event => onMenu(issue, event),
  }
  const content = (
    <>
      <StatusIcon status={issue.status} />
      <span className="tree-key">{issue.identifier}</span>
      <span className="tree-title">{issue.title}</span>
      {!compact && <span className="tree-status">{statusLabel(issue.status)}</span>}
    </>
  )
  return (
    <div ref={ref} className={cardClass('tree-issue', issue, compact && 'is-compact', open && 'is-open')} {...hover}>
      {count > 0 ? (
        <>
          <button type="button" className="tree-issue-main" onClick={() => onToggle(issue.id)} {...itemProps({ issue, level: 1, expandable: true, open })}>
            {content}
            <span className="tree-count">
              {count} {count === 1 ? 'sub-issue' : 'sub-issues'}
              <ChevronRight {...iconProps} size={14} className="tree-chevron" />
            </span>
          </button>
          <IssueLink identifier={issue.identifier} className="icon-button tree-open" aria-label={`Open ${issue.identifier}`} title="Open issue" tabIndex={-1}>
            <ArrowUpRight {...iconProps} size={14} />
          </IssueLink>
        </>
      ) : (
        <IssueLink identifier={issue.identifier} className="tree-issue-main" {...itemProps({ issue, level: 1 })}>{content}</IssueLink>
      )}
    </div>
  )
})

// The card at the root of the tree: what the issues belong to, how far along they are, and a few facts about it.
function RootCard({ label, name, issues, cardRef, children }) {
  const progress = useMemo(() => subIssueProgress(issues), [issues])
  return (
    <div ref={cardRef} className="tree-project">
      <span className="tree-project-label">{label}</span>
      <span className="tree-project-name">{name}</span>
      <div className="tree-project-progress">
        <ProgressRing done={progress.donePercent} size={22} showLabel={false} />
        <span><strong>{progress.done} of {progress.total}</strong> issues done</span>
      </div>
      <dl className="tree-project-facts">{children}</dl>
    </div>
  )
}

const projectFacts = project => (
  <>
    <dt>Lead</dt>
    <dd>{project.owner ? <><Avatar name={project.owner.name} />{project.owner.name}</> : 'No lead'}</dd>
    <dt>Team</dt>
    <dd>{project.team.name}</dd>
    <dt>Start</dt>
    <dd>{project.startDate ? formatDateWithYear(project.startDate) : 'Not set'}</dd>
    <dt>Target</dt>
    <dd>{project.targetDate ? formatDateWithYear(project.targetDate) : 'No target date'}</dd>
  </>
)

const teamFacts = team => (
  <>
    <dt>Key</dt>
    <dd>{team.key}</dd>
    <dt>Members</dt>
    <dd>{team.members?.length ?? 0}</dd>
    <dt>Cycles</dt>
    <dd>{!team.cycleWeeks ? 'Off' : team.cycleWeeks === 1 ? 'Every week' : `Every ${team.cycleWeeks} weeks`}</dd>
  </>
)

// Arrow keys move through the tree like a file tree: up and down between items, right opens (or steps into) an item,
// left closes it (or steps back to its parent), Home and End jump to the first and last items.
function moveInTree(event) {
  const keys = ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End']
  if (!keys.includes(event.key)) return
  const items = [...event.currentTarget.querySelectorAll('[data-tree-item]')]
  const current = document.activeElement?.closest('[data-tree-item]')
  const index = items.indexOf(current)
  if (index === -1) return
  const focus = item => item && item.focus()
  event.preventDefault()
  if (event.key === 'ArrowDown') focus(items[index + 1])
  else if (event.key === 'ArrowUp') focus(items[index - 1])
  else if (event.key === 'Home') focus(items[0])
  else if (event.key === 'End') focus(items.at(-1))
  else if (event.key === 'ArrowRight') {
    if (current.getAttribute('aria-expanded') === 'false') current.click()
    else if (current.getAttribute('aria-expanded') === 'true') focus(items.find(item => item.dataset.parent === current.dataset.id))
  } else if (event.key === 'ArrowLeft') {
    if (current.getAttribute('aria-expanded') === 'true') current.click()
    else focus(items.find(item => item.dataset.id === current.dataset.parent))
  }
}

// A project's or a team's issues as a tree map, growing from right to left: the Project (or Team) card on the right, its
// issues in the middle, and
// an opened issue's sub-issues on its left (indented under it on narrower screens). The lines reuse the sub-issue
// diagram's ConnectorLines. `issues` are the ones shown (after filters); `allIssues` count towards progress.
export default function ProjectTree({ project, team, issues, allIssues = issues }) {
  const owner = project ?? team
  const teamKey = project ? project.team.key : team.key
  const { openCreateIssue, showToast } = useShell()
  const canCreate = useCan('issue.create')
  const [openIds, setOpenIds] = useState(() => new Set())
  const [expanded, setExpanded] = useState(false)
  const [hovered, setHovered] = useState(null)
  const [branchIds, setBranchIds] = useState(() => new Map())
  const treeRef = useRef(null)
  const issuesRef = useRef(null)
  const projectRef = useRef(null)
  const cardRefs = useRef(new Map())

  const registerCard = useCallback((id, element) => {
    if (element) cardRefs.current.set(id, element)
    else cardRefs.current.delete(id)
  }, [])

  // An issue whose parent is not in this list still belongs here, so it shows as one of the top-level issues.
  const topLevel = useMemo(() => {
    const ids = new Set(issues.map(issue => issue.id))
    return sortSubIssues(issues.filter(issue => !issue.parent || !ids.has(issue.parent.id)))
  }, [issues])
  const { visible, hiddenCount, isCompact, canToggle } = useMemo(() => sliceSubIssues(topLevel, expanded), [topLevel, expanded])
  const visibleKey = visible.map(issue => issue.id).join(',')
  const visibleIds = useMemo(() => (visibleKey ? visibleKey.split(',') : []), [visibleKey])

  // The menu needs the full issue: project issues have it, kept up to date by their list. A sub-issue is loaded on
  // right-click and read from the query cache, so the menu never acts on stale fields such as labels or status, even
  // after a change made in the open menu (such as a label toggle).
  const { anchor, openIssueMenu, closeIssueMenu, closeIssueMenuFor } = useIssueMenu()
  const projectMenuIssue = anchor ? issues.find(item => item.identifier === anchor.identifier) : undefined
  const subMenuQuery = useIssue(anchor?.identifier, { enabled: Boolean(anchor) && !projectMenuIssue })
  const menuIssue = projectMenuIssue ?? (anchor && !subMenuQuery.isPlaceholderData ? subMenuQuery.data : undefined)
  useCancelPendingMenu(anchor, Boolean(menuIssue), closeIssueMenu)
  const menuHandler = useRef(null)
  useEffect(() => {
    menuHandler.current = (issue, event) => {
      openIssueMenu(issue, event)
      if (!issues.some(item => item.id === issue.id)) {
        fetchIssue(issue.identifier).catch(() => {
          if (closeIssueMenuFor(issue.identifier)) showToast(`Could not load ${issue.identifier}. Try again.`)
        })
      }
    }
  })
  const onMenu = useCallback((issue, event) => menuHandler.current?.(issue, event), [])

  const toggle = useCallback(id => {
    startTransition(() => setOpenIds(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    }))
  }, [])
  const branchLoaded = useCallback((issueId, key) => {
    setBranchIds(current => (current.get(issueId) === key ? current : new Map(current).set(issueId, key)))
  }, [])

  if (!issues.length) {
    return (
      <EmptyState illustration={Folder} title={`No issues in this ${project ? 'project' : 'team'} yet`}
        description={owner.archivedAt ? 'This project is archived. Restore it in Settings to add issues.' : `Issues you add to this ${project ? 'project' : 'team'} appear here as a tree.`}>
        {!owner.archivedAt && canCreate && (
          <button type="button" className="button is-primary" onClick={() => openCreateIssue(teamKey)}>Add issue</button>
        )}
      </EmptyState>
    )
  }

  // Hovering a sub-issue lights its line to the issue and the issue's line to the Project card.
  const mainHover = hovered ? (hovered.parentId ?? hovered.id) : null

  return (
    <div ref={treeRef} className="project-tree">
      <div ref={issuesRef} className="tree-issues" role="tree" aria-label={`Issues in ${owner.name}`} onKeyDown={moveInTree}>
        {visible.map(issue => {
          const open = openIds.has(issue.id)
          return (
            <div key={issue.id} className={open ? 'tree-row is-open' : 'tree-row'}>
              <IssueCard issue={issue} compact={isCompact} open={open} onRegister={registerCard} onToggle={toggle} onHover={setHovered} onMenu={onMenu} />
              {open && (
                <>
                  <SubIssueGroup parent={issue} level={2} topId={issue.id} register={registerCard} openIds={openIds} onToggle={toggle}
                    onHover={setHovered} onMenu={onMenu} onLoaded={key => branchLoaded(issue.id, key)} />
                  <BranchLines issuesRef={issuesRef} issueId={issue.id} cardRefs={cardRefs} idsKey={branchIds.get(issue.id) ?? ''}
                    hoveredId={hovered?.parentId === issue.id ? hovered.id : null} />
                </>
              )}
            </div>
          )
        })}
        {canToggle && (
          <button type="button" className="tree-more" aria-expanded={expanded} onClick={() => startTransition(() => setExpanded(value => !value))}>
            {expanded ? 'Show fewer' : `Show ${hiddenCount} more`}
          </button>
        )}
      </div>

      <div className="tree-project-wrap">
        <RootCard label={project ? 'Project' : 'Team'} name={owner.name} issues={allIssues} cardRef={projectRef}>
          {project ? projectFacts(project) : teamFacts(team)}
        </RootCard>
      </div>

      <ConnectorLines diagramRef={treeRef} parentRef={projectRef} cardRefs={cardRefs} visibleIds={visibleIds} hoveredId={mainHover} className="tree-main-lines" />

      {menuIssue && (
        <IssueContextMenu key={`${menuIssue.identifier}-${anchor.x}-${anchor.y}`} issue={menuIssue} x={anchor.x} y={anchor.y}
          trigger={anchor.trigger} onClose={closeIssueMenu} />
      )}
    </div>
  )
}

// Lines from an opened issue's sub-issues to that issue's card. Both ends scroll together, so they are not re-measured
// while scrolling; they appear without the draw-in animation, and are hidden on narrower screens (sub-issues indent).
function BranchLines({ issuesRef, issueId, cardRefs, idsKey, hoveredId }) {
  const ids = useMemo(() => (idsKey ? idsKey.split(',') : []), [idsKey])
  // Looks the issue card up when the lines are measured, so it is always the card on screen now.
  const target = useMemo(() => ({ get current() { return cardRefs.current.get(issueId) ?? null } }), [cardRefs, issueId])
  return <ConnectorLines diagramRef={issuesRef} parentRef={target} cardRefs={cardRefs} visibleIds={ids} hoveredId={hoveredId}
    drawIn={false} followScroll={false} className="tree-branch-lines" />
}
