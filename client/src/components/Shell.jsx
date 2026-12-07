import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Outlet, matchPath, useLocation, useNavigationType } from 'react-router'
import CommandMenu from './CommandMenu.jsx'
import CreateIssueDialog from './CreateIssueDialog.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
import Sidebar from './Sidebar.jsx'
import Toast from './Toast.jsx'
import IssueCreatedToast from './IssueCreatedToast.jsx'
import { recall, remember } from '../lib/pageMemory.js'
import { canOpen, deniedMessage } from '../lib/permissions.js'
import { useCan, useMe } from '../lib/queries.js'
import { ShellContext } from '../lib/shellContext.js'

const isTypingIn = target =>
  target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"], [role="listbox"], .popover-panel')

function useScrollMemory() {
  const { key } = useLocation()
  const navigationType = useNavigationType()

  useEffect(() => {
    let frame = 0
    function save() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => remember('scroll', key, window.scrollY))
    }
    window.addEventListener('scroll', save, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', save)
    }
  }, [key])

  useLayoutEffect(() => {
    const top = navigationType === 'POP' ? recall('scroll', key) ?? 0 : 0
    let tries = 0
    let frame = 0
    function restore() {
      window.scrollTo({ top, behavior: 'instant' })
      if (Math.abs(window.scrollY - top) > 1 && tries++ < 60) frame = requestAnimationFrame(restore)
    }
    restore()
    return () => cancelAnimationFrame(frame)
  }, [key, navigationType])
}

export default function Shell() {
  const { pathname } = useLocation()
  const [createIssue, setCreateIssue] = useState({ open: false, teamKey: '', cycleId: null, projectId: null })
  const [commandMenuOpen, setCommandMenuOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const [createdIssue, setCreatedIssue] = useState(null)
  const hideCreatedIssue = useCallback(() => setCreatedIssue(null), [])
  const closeCreateIssue = () => setCreateIssue({ open: false, teamKey: '', cycleId: null, projectId: null })
  const hideToast = useCallback(() => setToast(null), [])
  const settingsOpen = Boolean(matchPath('/settings/*', pathname))
  const pageTeamKey = matchPath('/team/:teamKey', pathname)?.params.teamKey ?? ''
  // On a project page every way of opening "New issue" (button, sidebar, the C shortcut) starts in that project.
  const pageProjectId = matchPath('/projects/:projectId', pathname)?.params.projectId ?? null
  // On My issues a new issue starts assigned to you, so it shows up in the list you made it from.
  const onMyIssues = Boolean(matchPath('/my-issues', pathname))

  const me = useMe().data
  const canCreate = useCan('issue.create')
  const canSearch = canOpen(me, 'work')
  // With creating turned off (buttons are hidden then), the C shortcut explains why instead of opening a form the server
  // would refuse. Someone whose role shows no issues at all gets no shortcuts.
  const openCreateIssue = useCallback(
    (teamKey, cycleId = null) => {
      if (!canSearch) return
      if (!canCreate) return setToast({ message: deniedMessage('issue.create'), id: crypto.randomUUID() })
      setCreateIssue({ open: true, id: crypto.randomUUID(), teamKey: teamKey ?? pageTeamKey, cycleId, projectId: pageProjectId, assignToMe: onMyIssues })
    },
    [canSearch, canCreate, pageTeamKey, pageProjectId, onMyIssues],
  )
  const shell = useMemo(() => ({
    openCreateIssue,
    openCommandMenu: () => setCommandMenuOpen(canSearch),
    showToast: message => setToast({ message, id: crypto.randomUUID() }),
    showIssueCreated: issue => setCreatedIssue(issue),
  }), [openCreateIssue, canSearch])

  useEffect(() => {
    function handleShortcut(event) {
      if (document.querySelector('dialog[open]')) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandMenuOpen(canSearch)
        return
      }
      const plainC = event.key.toLowerCase() === 'c' && !event.ctrlKey && !event.metaKey && !event.altKey
      if (plainC && !isTypingIn(event.target)) {
        event.preventDefault()
        openCreateIssue()
      }
    }
    document.addEventListener('keydown', handleShortcut)
    return () => document.removeEventListener('keydown', handleShortcut)
  }, [openCreateIssue, canSearch])

  useScrollMemory()


  return (
    <ShellContext.Provider value={shell}>
      <div className={settingsOpen ? 'shell shell-settings' : 'shell'}>
        {!settingsOpen && <Sidebar />}
        <main className="shell-main">
          <ErrorBoundary resetKey={pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
      {createIssue.open && (
        <CreateIssueDialog
          key={createIssue.id}
          defaultTeamKey={createIssue.teamKey}
          cycleId={createIssue.cycleId}
          projectId={createIssue.projectId}
          assignToMe={createIssue.assignToMe}
          onClose={closeCreateIssue}
        />
      )}
      {commandMenuOpen && <CommandMenu onClose={() => setCommandMenuOpen(false)} />}
      {toast && <Toast key={toast.id} message={toast.message} onDone={hideToast} />}
      {createdIssue && (
        <IssueCreatedToast key={createdIssue.id} issue={createdIssue} dialogOpen={createIssue.open} onDone={hideCreatedIssue}
          onOpen={() => { hideCreatedIssue(); closeCreateIssue() }} />
      )}
    </ShellContext.Provider>
  )
}
