// The words that go with a progress ring: "3 of 8 done · 2 in progress", or "No issues yet".
export function progressCaption({ issueCount = 0, doneCount = 0, inProgressCount = 0 } = {}) {
  if (!issueCount) return 'No issues yet'
  return `${doneCount} of ${issueCount} done${inProgressCount ? ` · ${inProgressCount} in progress` : ''}`
}
