import { Navigate, Outlet } from 'react-router'
import QueryState from './QueryState.jsx'
import { can, canOpen, homePath } from '../lib/permissions.js'
import { useMe } from '../lib/queries.js'

// A page someone's role doesn't include takes them to their home page instead, so they never see a "no access" screen.
// Pass `page` (overview, issues, projects, people, momentum, audit, or work for any page with issues) or `permissions`,
// a list of which any one is enough.
export default function RequirePermission({ page, permissions = [] }) {
  const me = useMe()
  return (
    <QueryState query={me} label="your account" skeleton="page">
      {user => {
        const ok = page ? canOpen(user, page) : permissions.some(permission => can(user, permission))
        return ok ? <Outlet /> : <Navigate to={homePath(user)} replace />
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
