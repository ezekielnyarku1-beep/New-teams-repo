import { Navigate, Outlet } from 'react-router'
import QueryState from './QueryState.jsx'
import NoAccessPage from '../pages/NoAccessPage.jsx'
import { canOpen, canUse, homePath, pageOffMessages, permissionOffMessages } from '../lib/permissions.js'
import { useMe } from '../lib/queries.js'

// Pages behind a role's access show a plain "no access" page instead of a load error from the server.
// Pass `page` (overview, issues, projects, people, momentum, audit, or work for any of the first three) or `permission`.
export default function RequirePermission({ page, permission }) {
  const me = useMe()
  return (
    <QueryState query={me} label="your account" skeleton="page">
      {user => {
        const ok = page ? canOpen(user, page) : canUse(user, permission)
        return ok ? <Outlet /> : <NoAccessPage reason={page ? pageOffMessages[page] : permissionOffMessages[permission]} />
      }}
    </QueryState>
  )
}

// The address "/" sends each person to the first page their role lets them open.
export function GoHome() {
  const me = useMe()
  return (
    <QueryState query={me} label="your account" skeleton="page">
      {user => <Navigate to={homePath(user)} replace />}
    </QueryState>
  )
}
