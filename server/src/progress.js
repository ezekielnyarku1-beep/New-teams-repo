export function calculateProgress(countsByStatus) {
  const count = status => countsByStatus[status] ?? 0
  const issueCount = Object.values(countsByStatus).reduce((total, value) => total + value, 0)
  const activeCount = issueCount
  // Rounded, except that 100% means everything and 0% means nothing: 199 of 200 is 99%, not 100%, and 1 of 300 is 1%.
  const percentOfActive = value => {
    if (activeCount === 0 || value === 0) return 0
    if (value === activeCount) return 100
    return Math.min(99, Math.max(1, Math.round((value / activeCount) * 100)))
  }

  return {
    issueCount,
    activeCount,
    doneCount: count('DONE'),
    inProgressCount: count('IN_PROGRESS'),
    donePercent: percentOfActive(count('DONE')),
    inProgressPercent: percentOfActive(count('DONE') + count('IN_PROGRESS')) - percentOfActive(count('DONE')),
  }
}
