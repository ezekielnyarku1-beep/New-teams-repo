const statusOrder = {
  IN_PROGRESS: 0,
  IN_REVIEW: 1,
  TODO: 2,
  BACKLOG: 3,
  DONE: 4,
  CANCELED: 5,
}

const priorityOrder = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
  NO_PRIORITY: 4,
}

export const compactThreshold = 6
export const collapseThreshold = 12
export const initialVisibleCount = 8

export const isClosedSubIssue = status => status === 'DONE' || status === 'CANCELED'

export function sortSubIssues(children = []) {
  return [...children].sort((a, b) =>
    (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9)
    || (priorityOrder[a.priority] ?? 9) - (priorityOrder[b.priority] ?? 9)
    || (a.identifier ?? '').localeCompare(b.identifier ?? '', undefined, { numeric: true }),
  )
}

export function subIssueProgress(children = []) {
  const active = children.filter(child => child.status !== 'CANCELED')
  const total = active.length
  const done = active.filter(child => child.status === 'DONE').length
  const donePercent = total ? Math.round((done / total) * 100) : 0
  return { done, total, donePercent }
}

export function sliceSubIssues(sorted, expanded = false) {
  const isCompact = sorted.length > compactThreshold
  const canToggle = sorted.length > collapseThreshold
  const visible = canToggle && !expanded ? sorted.slice(0, initialVisibleCount) : sorted
  return {
    visible,
    hiddenCount: sorted.length - visible.length,
    isCompact,
    canToggle,
  }
}

// Lines from each card to the parent card: every card's line runs right and curves into one vertical trunk (turning
// toward the parent), the trunk spans all of them, and one line runs from the trunk to the parent card.
// `route` is the full way from a card to the parent, drawn over the rest when that card is hovered.
export function buildConnectorPaths(cards, parent) {
  if (!cards?.length || !parent) return { branches: [], trunk: '', stem: '', trunkX: 0 }
  const round = value => Math.round(value * 10) / 10
  const maxRight = Math.max(...cards.map(card => card.right))
  const trunkX = round(maxRight + Math.max(0, parent.left - maxRight) / 2)
  const targetY = round(parent.centerY)
  const ys = cards.map(card => round(card.centerY))
  const top = Math.min(...ys, targetY)
  const bottom = Math.max(...ys, targetY)
  let topCorner = 0
  let bottomCorner = 0

  const branches = cards.map((card, index) => {
    const x = round(card.right)
    const y = ys[index]
    const toParent = targetY - y
    if (Math.abs(toParent) < 1) {
      const d = `M ${x} ${y} L ${trunkX} ${y}`
      return { id: card.id, d, route: d }
    }
    const corner = round(Math.max(0, Math.min(8, Math.abs(toParent) / 2, (trunkX - x) / 2)))
    const turnY = round(y + Math.sign(toParent) * corner)
    if (y === top) topCorner = corner
    if (y === bottom) bottomCorner = corner
    const d = `M ${x} ${y} L ${round(trunkX - corner)} ${y} Q ${trunkX} ${y} ${trunkX} ${turnY}`
    return { id: card.id, d, route: `${d} L ${trunkX} ${targetY}` }
  })

  return {
    branches,
    trunk: bottom - top >= 1 ? `M ${trunkX} ${round(top + topCorner)} L ${trunkX} ${round(bottom - bottomCorner)}` : '',
    // `overlap` lets the last line run a little under the target card, so a join never shows a gap.
    stem: `M ${trunkX} ${targetY} L ${round(parent.left + (parent.overlap ?? 0))} ${targetY}`,
    trunkX,
  }
}
