import EmptyState from '../../components/EmptyState.jsx'
import { Search } from '../../components/EmptyPictures.jsx'
import { useId, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { ArrowLeft, ChevronDown, ScrollText, Settings2, UserRound, UsersRound, Network } from 'lucide-react'
import Popover from '../../components/Popover.jsx'
import { useMe } from '../../lib/queries.js'
import { iconProps } from '../../lib/icons.js'
import { auditInApp, can, homePath, settingsPermissions } from '../../lib/permissions.js'
import './settings.css'

// Each page shows for anyone whose role has one of its `permissions` (App.jsx guards the same way).
const destinations = [
  { path: '/settings/personal', label: 'Preferences', icon: UserRound },
  { path: '/settings/users', label: 'People and roles', icon: UsersRound, permissions: settingsPermissions.users },
  { path: '/settings/teams', label: 'Teams', icon: Network, permissions: settingsPermissions.teams },
  { path: '/settings/audit', label: 'Audit log', icon: ScrollText, permissions: settingsPermissions.audit },
]

function SettingsDirectory({ current, items, onChoose, className }) {
  const searchId = useId()
  const [filter, setFilter] = useState('')
  const term = filter.trim().toLowerCase()
  const matches = items.filter(item => item.label.toLowerCase().includes(term))

  return (
    <div className={className}>
      <label htmlFor={searchId} className="visually-hidden">Search settings</label>
      <input id={searchId} className="input" type="search" placeholder="Search settings" value={filter} onChange={event => setFilter(event.target.value)} />
      <ul className="settings-nav-group">
        {matches.map(({ path, label, icon: Icon }) => (
          <li key={path}>
            <Link to={path} aria-current={path === current ? 'page' : undefined} onClick={onChoose}>
              <Icon {...iconProps} /><span>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {!matches.length && (onChoose
        ? <p className="picker-empty" role="status">No matching settings</p>
        : <EmptyState illustration={Search} title="No matching settings" description="Try a different settings name." compact role="status" />)}
    </div>
  )
}

function SettingsNavigation({ current, items, home }) {
  const selected = items.find(item => item.path === current)
  const CurrentIcon = selected?.icon ?? Settings2

  return (
    <nav className="settings-sidebar" aria-label="Settings">
      {/* Someone whose only page is in Settings (an auditor, say) has no app to go back to. */}
      {home.startsWith('/settings') ? <span className="settings-back" aria-hidden="true" /> : <Link to={home} className="settings-back"><ArrowLeft {...iconProps} />Back to app</Link>}
      <div className="settings-mobile-directory">
        <Popover
          label={`Settings sections, ${selected?.label ?? 'Settings'}`}
          buttonClassName="button settings-switch"
          align="end"
          buttonContent={<><CurrentIcon {...iconProps} /><span>{selected?.label ?? 'Settings'}</span><ChevronDown {...iconProps} /></>}
        >
          {close => <SettingsDirectory current={current} items={items} onChoose={close} className="settings-directory-panel" />}
        </Popover>
      </div>
      <SettingsDirectory current={current} items={items} className="settings-directory" />
    </nav>
  )
}

export default function SettingsLayout() {
  const { data: user } = useMe()
  const { pathname } = useLocation()
  const current = pathname.toLowerCase().replace(/\/$/, '')
  // Auditors read the audit log in the app (see auditInApp), so Settings doesn't list it for them.
  const items = destinations.filter(item => (!item.permissions || item.permissions.some(permission => can(user, permission)))
    && !(item.path === '/settings/audit' && auditInApp(user)))

  return (
    <div className="settings">
      <SettingsNavigation key={current} current={current} items={items} home={homePath(user)} />
      <div className="settings-body"><Outlet /></div>
    </div>
  )
}
