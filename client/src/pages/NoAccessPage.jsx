import { Link } from 'react-router'
import EmptyState from '../components/EmptyState.jsx'
import { Access } from '../components/EmptyPictures.jsx'
import { homePath } from '../lib/permissions.js'
import { useMe } from '../lib/queries.js'
import './auth/auth.css'

export default function NoAccessPage({ reason }) {
  const me = useMe()
  return (
    <EmptyState illustration={Access} title="You do not have access to this page" description={reason ? `${reason} Ask an admin if you need it.` : 'Ask an admin if you need access.'} heading="h1">
      <Link to={homePath(me.data)} className="button">
        Go to your home page
      </Link>
    </EmptyState>
  )
}
