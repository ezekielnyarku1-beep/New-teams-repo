import ProgressRing from './ProgressRing.jsx'

// Small marker shown on issue rows and board cards: sub-issue progress.
export default function IssueMarkers({ issue }) {
  if (!issue.subIssues) return null
  return (
    <span className="issue-markers">
      {issue.subIssues && (
        <span className="issue-marker" title={`${issue.subIssues.done} of ${issue.subIssues.total} sub-issues done`}>
          <ProgressRing done={issue.subIssues.total ? Math.round(100 * issue.subIssues.done / issue.subIssues.total) : 0} size={14} showLabel={false} />
          {issue.subIssues.done}/{issue.subIssues.total}
        </span>
      )}
    </span>
  )
}

export function markersText(issue) {
  return [
    issue.subIssues && `${issue.subIssues.done} of ${issue.subIssues.total} sub-issues done`,
  ].filter(Boolean).map(text => `, ${text}`).join('')
}
