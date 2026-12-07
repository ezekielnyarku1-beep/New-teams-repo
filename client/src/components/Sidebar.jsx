import EmptyState from './EmptyState.jsx'
import { People } from './EmptyPictures.jsx'
import { useRef, useState, useSyncExternalStore } from 'react'
import { matchPath, useLocation, useSearchParams } from 'react-router'
import { Activity as ActivityIcon, ChevronDown, CircleDot, Gauge, IterationCcw, Folder, LayoutGrid, ListChecks, Menu, ScrollText, Search, SquarePen, X } from 'lucide-react'
import AccountMenu from './AccountMenu.jsx'
import ContextLink from './ContextLink.jsx'
import NotificationBell from './NotificationBell.jsx'
import Dialog from './Dialog.jsx'
import { canOpen } from '../lib/permissions.js'
import { prefetchPage, useCan, useMe, useTeams } from '../lib/queries.js'
import { iconProps } from '../lib/icons.js'
import { useShell } from '../lib/shellContext.js'
import { useRememberedList } from '../lib/sidebarMemory.js'
import './sidebar.css'

const icons = {
  overview: LayoutGrid,
  myIssues: ListChecks,
  issues: CircleDot,
  projects: Folder,
  activity: ActivityIcon,
  momentum: Gauge,
  cycles: IterationCcw,
  audit: ScrollText,
}

const mobileNavigation = window.matchMedia('(max-width: 768px)')

function SidebarSkeleton({ label, count = 3 }) {
  return (
    <div className="sidebar-skeleton" role="status">
      <span className="visually-hidden">Loading {label}…</span>
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className="sidebar-skeleton-row" aria-hidden="true">
          <span className="skeleton skeleton-dot" style={{ width: 16, height: 16 }} />
          <span className="skeleton skeleton-line" style={{ width: `${[60, 45, 70][index % 3]}%` }} />
        </span>
      ))}
    </div>
  )
}
function subscribeToNavigationWidth(onChange) {
  mobileNavigation.addEventListener('change', onChange)
  return () => mobileNavigation.removeEventListener('change', onChange)
}

function usesMobileNavigation() {
  return mobileNavigation.matches
}

function initials(name) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase()
}

function Chevron() {
  return <ChevronDown {...iconProps} className="sidebar-chevron" />
}

function SidebarLink({ to, active, icon: Icon, children }) {
  return (
    <ContextLink to={to} className="sidebar-item" aria-current={active ? 'page' : undefined} onPointerEnter={() => prefetchPage(to)}>
      {Icon && <Icon {...iconProps} className="sidebar-icon" />}
      {children}
    </ContextLink>
  )
}

function Section({ id, title, closed, onToggle, children }) {
  return (
    <section className="sidebar-section" aria-labelledby={`sidebar-${id}-heading`}>
      <h2 className="sidebar-heading">
        <button type="button" id={`sidebar-${id}-heading`} className="sidebar-heading-button"
          aria-expanded={!closed} aria-controls={`sidebar-${id}`} onClick={onToggle}>
          {title}
          <Chevron />
        </button>
      </h2>
      <div id={`sidebar-${id}`} hidden={closed}>
        {children}
      </div>
    </section>
  )
}

function useCurrentTeam() {
  const { pathname } = useLocation()
  const [searchParams] = useSearchParams()
  const teamPage = matchPath('/team/:teamKey/*', pathname)?.params.teamKey
  const issueTeam = matchPath('/issue/:identifier', pathname)?.params.identifier.replace(/-\d+$/, '')
  return (teamPage ?? issueTeam ?? searchParams.get('team') ?? '').toUpperCase()
}

export default function Sidebar() {
  const isMobile = useSyncExternalStore(subscribeToNavigationWidth, usesMobileNavigation)
  const [menuOpen, setMenuOpen] = useState(false)
  const [wasMobile, setWasMobile] = useState(isMobile)
  if (wasMobile !== isMobile) {
    setWasMobile(isMobile)
    setMenuOpen(false)
  }
  const closeButton = useRef(null)
  const { pathname } = useLocation()
  const [searchParams] = useSearchParams()
  const pageTeam = searchParams.get('team')
  const { openCreateIssue, openCommandMenu } = useShell()
  const me = useMe()
  // Only the pages this person's role lets them open are listed.
  const can = page => canOpen(me.data, page)
  const seesTeams = can('issues') || can('projects')
  const canCreate = useCan('issue.create')
  const teams = useTeams(seesTeams)
  const closedSections = useRememberedList('closed-sections')
  const openTeams = useRememberedList('open-teams')
  const currentTeam = useCurrentTeam()
  const [shownTeam, setShownTeam] = useState('')
  if (shownTeam !== currentTeam) {
    setShownTeam(currentTeam)
    if (currentTeam) openTeams.add(currentTeam)
  }

  const onPath = path => pathname === path || pathname.startsWith(`${path}/`)

  function closeMenu() {
    closeButton.current?.closest('dialog')?.close()
    setMenuOpen(false)
  }

  const links = (
    <nav aria-label="Main" className={isMobile ? 'navigation-drawer-links' : 'sidebar'}
      onClick={event => { if (isMobile && event.target.closest('a')) closeMenu() }}>
      <div className="sidebar-top">
        {me.data && <AccountMenu me={me.data} />}
        {can('work') && <button type="button" className="icon-button" aria-label="Search" title="Search · Ctrl K" onClick={() => { closeMenu(); openCommandMenu() }}>
          <Search {...iconProps} />
        </button>}
        {/* On a phone the bell sits in the top bar, so the menu does not repeat it. */}
        {can('issues') && !isMobile && <NotificationBell />}
        {canCreate && <button type="button" className="icon-button" aria-label="New issue" title="New issue · C" onClick={() => { closeMenu(); openCreateIssue() }}>
          <SquarePen {...iconProps} />
        </button>}
      </div>

      <div className="sidebar-scroll">
        <ul className="sidebar-links">
          {can('overview') && (
            <li>
              <SidebarLink to="/overview" active={onPath('/overview')} icon={icons.overview}>Overview</SidebarLink>
            </li>
          )}
          {can('issues') && (
            <li>
              <SidebarLink to="/my-issues" active={onPath('/my-issues')} icon={icons.myIssues}>My issues</SidebarLink>
            </li>
          )}
          {me.data && can('people') && (
            <li>
              <SidebarLink to={`/people/${me.data.id}`} active={pathname === `/people/${me.data.id}`} icon={icons.activity}>My activity</SidebarLink>
            </li>
          )}
        </ul>

        {(can('projects') || can('momentum') || can('audit')) && (
          <Section id="workspace" title="Workspace" closed={closedSections.has('workspace')} onToggle={() => closedSections.toggle('workspace')}>
            <ul className="sidebar-links">
              {can('projects') && (
                <li>
                  <SidebarLink to="/projects" active={onPath('/projects') && !pageTeam} icon={icons.projects}>Projects</SidebarLink>
                </li>
              )}
              {can('momentum') && (
                <li>
                  <SidebarLink to="/momentum" active={pathname === '/momentum'} icon={icons.momentum}>Team momentum</SidebarLink>
                </li>
              )}
              {can('audit') && (
                <li>
                  <SidebarLink to="/settings/audit" active={false} icon={icons.audit}>Audit log</SidebarLink>
                </li>
              )}
            </ul>
          </Section>
        )}

        {seesTeams && <Section id="teams" title="Your teams" closed={closedSections.has('teams')} onToggle={() => closedSections.toggle('teams')}>
          {teams.isError && (
            <p className="sidebar-note is-error" role="alert">
              Teams could not load.{' '}
              <button type="button" className="link-button" onClick={() => teams.refetch()}>
                Try again
              </button>
            </p>
          )}
          {teams.isPending && <SidebarSkeleton label="teams" />}
          {teams.data?.length === 0 && <EmptyState illustration={People} title="No teams yet" description="Your teams appear here." compact />}
          <ul className="sidebar-links">
            {(teams.data ?? []).map(team => {
              const open = openTeams.has(team.key)
              const inTeam = team.key === currentTeam
              return (
                <li key={team.key}>
                  <button type="button" className="sidebar-item sidebar-team" aria-expanded={open}
                    aria-controls={`sidebar-team-${team.key}`} onClick={() => openTeams.toggle(team.key)}>
                    <span className="sidebar-team-icon" aria-hidden="true">{initials(team.name)}</span>
                    <span className="sidebar-item-text">{team.name}</span>
                    <Chevron />
                  </button>
                  <ul id={`sidebar-team-${team.key}`} className="sidebar-links sidebar-team-links" hidden={!open}>
                    {can('issues') && (
                      <li>
                        <SidebarLink to={`/team/${team.key}`} active={inTeam && !onPath('/projects') && !onPath(`/team/${team.key}/cycles`)} icon={icons.issues}>
                          Issues
                        </SidebarLink>
                      </li>
                    )}
                    {can('issues') && team.cycleWeeks && (
                      <li>
                        <SidebarLink to={`/team/${team.key}/cycles`} active={onPath(`/team/${team.key}/cycles`)} icon={icons.cycles}>
                          Cycles
                        </SidebarLink>
                      </li>
                    )}
                    {can('projects') && (
                      <li>
                        <SidebarLink to={`/projects?team=${team.key}`} active={pathname === '/projects' && pageTeam === team.key} icon={icons.projects}>
                          Projects
                        </SidebarLink>
                      </li>
                    )}
                  </ul>
                </li>
              )
            })}
          </ul>
        </Section>}

      </div>
    </nav>
  )

  if (!isMobile) return links

  return (
    <div className="mobile-navigation">
      <button type="button" className="icon-button navigation-toggle" aria-label="Open menu"
        aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
        <Menu {...iconProps} size={22} />
      </button>
      <div className="mobile-navigation-actions">
        {can('work') && <button type="button" className="icon-button" aria-label="Search" onClick={openCommandMenu}>
          <Search {...iconProps} size={20} />
        </button>}
        {can('issues') && <NotificationBell size={20} />}
        {canCreate && <button type="button" className="icon-button" aria-label="New issue" onClick={() => openCreateIssue()}>
          <SquarePen {...iconProps} size={20} />
        </button>}
      </div>
      {menuOpen && (
        <Dialog label="Main menu" className="navigation-drawer" onClose={closeMenu}>
          <div className="navigation-drawer-content">
            <button ref={closeButton} type="button" className="icon-button navigation-close" aria-label="Close menu" data-autofocus onClick={closeMenu}>
              <X {...iconProps} size={22} />
            </button>
            {links}
          </div>
        </Dialog>
      )}
    </div>
  )
}
