import { Outlet } from 'react-router'
import QueryState from './QueryState.jsx'
import NoAccessPage from '../pages/NoAccessPage.jsx'
import { canUse, permissionOffMessages } from '../lib/permissions.js'
import { useMe } from '../lib/queries.js'

// Pages behind a member permission (Inbox, activity) show a plain "no access" page when an admin turned it off,
// instead of a load error from the server.
export default function RequirePermission({ permission }) {
  const me = useMe()
  return (
    <QueryState query={me} label="your account" skeleton="page">
      {user => (canUse(user, permission) ? <Outlet /> : <NoAccessPage reason={permissionOffMessages[permission]} />)}
    </QueryState>
  )
}
