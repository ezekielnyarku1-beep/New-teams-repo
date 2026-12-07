import { Bell } from 'lucide-react'
import { useNavigate } from 'react-router'
import Avatar from './Avatar.jsx'
import Popover from './Popover.jsx'
import StatusIcon from './StatusIcon.jsx'
import { formatDateTime } from '../lib/format.js'
import { iconProps } from '../lib/icons.js'
import { useMarkNotifications, useNotifications } from '../lib/queries.js'
import './notifications.css'

const actions = {
  ASSIGNED: 'assigned you',
  MENTIONED: 'mentioned you on',
  COMMENTED: 'commented on',
  STATUS_CHANGED: 'changed the status of',
}

const countLabel = count => (count > 99 ? '99+' : String(count))

// A bell with the number of unread notifications. It opens a list of who assigned or mentioned the person, commented
// on their issues or changed their status. Opening one marks it read and goes to the issue.
export default function NotificationBell({ size, onNavigate }) {
  const notifications = useNotifications()
  const unread = notifications.data?.unreadCount ?? 0
  const label = unread ? `Notifications, ${unread} unread` : 'Notifications'

  return (
    <Popover
      label={label}
      buttonClassName="icon-button notification-bell"
      triggerProps={{ title: 'Notifications' }}
      popupRole="dialog"
      align="start"
      buttonContent={
        <>
          <Bell {...iconProps} size={size} />
          {unread > 0 && <span className="notification-count" aria-hidden="true">{countLabel(unread)}</span>}
        </>
      }
    >
      {close => <NotificationPanel query={notifications} onClose={() => { close(); onNavigate?.() }} />}
    </Popover>
  )
}

function NotificationPanel({ query, onClose }) {
  const navigate = useNavigate()
  const mark = useMarkNotifications()
  const { data } = query

  function open(notification) {
    if (!notification.read) mark.mutate({ id: notification.id, read: true })
    onClose()
    navigate(`/issue/${notification.issue.identifier}`)
  }

  return (
    <div className="notification-panel" role="region" aria-label="Notifications">
      <div className="notification-panel-head">
        <h2>Notifications</h2>
        {data?.unreadCount > 0 && (
          <button type="button" className="button notification-mark-all" onClick={() => mark.mutate()}>Mark all read</button>
        )}
      </div>
      {mark.error && <p className="inline-error" role="alert">{mark.error.message}</p>}
      {query.isPending ? (
        <p className="notification-empty" role="status">Loading…</p>
      ) : query.isError ? (
        <p className="inline-error" role="alert">Could not load notifications. {query.error.message}</p>
      ) : data.notifications.length === 0 ? (
        <p className="notification-empty">
          Nothing yet. You’ll see it here when someone assigns you, mentions you, or comments on your issues.
        </p>
      ) : (
        <ul className="notification-list">
          {data.notifications.map(notification => (
            <li key={notification.id} className={notification.read ? 'notification-item' : 'notification-item is-unread'}>
              <button type="button" className="notification-open" onClick={() => open(notification)}>
                <Avatar name={notification.actor.name} />
                <span className="notification-text">
                  <span>
                    <strong>{notification.actor.name}</strong> {actions[notification.type] ?? 'updated'}{' '}
                    <span className="muted">{notification.issue.identifier}</span>
                  </span>
                  <span className="notification-title">
                    <StatusIcon status={notification.issue.status} />
                    <span>{notification.issue.title}</span>
                  </span>
                  <time dateTime={notification.createdAt}>{formatDateTime(notification.createdAt)}</time>
                </span>
                {!notification.read && <span className="visually-hidden">, unread</span>}
              </button>
              <button
                type="button"
                className={`notification-toggle${notification.read ? '' : ' is-unread'}`}
                aria-label={notification.read ? `Mark ${notification.issue.identifier} notification unread` : `Mark ${notification.issue.identifier} notification read`}
                title={notification.read ? 'Mark unread' : 'Mark read'}
                onClick={() => mark.mutate({ id: notification.id, read: !notification.read })}
              >
                <span className="notification-dot" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
