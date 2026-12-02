import ContextLink from './ContextLink.jsx'

// The issue an activity entry is about. A deleted issue has no page, so it is shown as plain text instead of a link.
export default function ActivityIssueLink({ issue, className, children }) {
  if (issue.deleted) {
    return <span className={className} title="This issue was deleted">{children}</span>
  }
  return (
    <ContextLink to={`/issue/${issue.identifier}`} className={className} name={issue.identifier} openLabel="Open issue">
      {children}
    </ContextLink>
  )
}
