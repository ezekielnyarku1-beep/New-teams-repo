import EmptyState from '../components/EmptyState.jsx'
import { Signpost } from '../components/EmptyPictures.jsx'
import { Link } from 'react-router'
import { homePath } from '../lib/permissions.js'
import { useMe } from '../lib/queries.js'

export default function NotFoundPage() {
  const me = useMe()
  return (
    <EmptyState illustration={Signpost} title="Page not found" description="This page does not exist, or you do not have access to it." heading="h1">
      <Link to={homePath(me.data)} className="button">
        Go to your home page
      </Link>
    </EmptyState>
  )
}
