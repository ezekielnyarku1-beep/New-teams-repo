export function calculateProgress(countsByStatus) {
  const count = status => countsByStatus[status] ?? 0
  const issueCount = Object.values(countsByStatus).reduce((total, value) => total + value, 0)
  // Rounded, except that 100% means everything and 0% means nothing: 199 of 200 is 99%, not 100%, and 1 of 300 is 1%.
  const percentOfAll = value => {
    if (issueCount === 0 || value === 0) return 0
    if (value === issueCount) return 100
    return Math.min(99, Math.max(1, Math.round((value / issueCount) * 100)))
  }

  return {
    issueCount,
    doneCount: count('DONE'),
    inProgressCount: count('IN_PROGRESS') + count('IN_REVIEW'),
    donePercent: percentOfAll(count('DONE')),
    // In review is still work in progress: started, not finished.
    inProgressPercent: percentOfAll(count('DONE') + count('IN_PROGRESS') + count('IN_REVIEW')) - percentOfAll(count('DONE')),
  }
}
