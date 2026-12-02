import { Outlet } from 'react-router'
import QueryState from './QueryState.jsx'
import NoAccessPage from '../pages/NoAccessPage.jsx'
import { isAdminRole } from '../lib/permissions.js'
import { useMe } from '../lib/queries.js'

export default function RequireAdmin() {
  const me = useMe()
  return (
    <QueryState query={me} label="your account" skeleton="settings">
      {user => (isAdminRole(user.role) ? <Outlet /> : <NoAccessPage />)}
    </QueryState>
  )
}
