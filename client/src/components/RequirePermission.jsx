import { Navigate, Outlet } from 'react-router'
import QueryState from './QueryState.jsx'
import NoAccessPage from '../pages/NoAccessPage.jsx'
import { can, canOpen, deniedMessage, homePath, pageDeniedMessage } from '../lib/permissions.js'
import { useMe } from '../lib/queries.js'

// Pages a role doesn't include show a plain "no access" page instead of a load error from the server.
// Pass `page` (overview, issues, projects, people, momentum, audit, or work for any page with issues) or `permissions`,
// a list of which any one is enough.
export default function RequirePermission({ page, permissions = [] }) {
  const me = useMe()
  return (
    <QueryState query={me} label="your account" skeleton="page">
      {user => {
        const ok = page ? canOpen(user, page) : permissions.some(permission => can(user, permission))
        return ok ? <Outlet /> : <NoAccessPage reason={page ? pageDeniedMessage(page) : deniedMessage(permissions[0])} />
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
