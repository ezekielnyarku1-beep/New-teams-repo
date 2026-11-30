import { useState } from 'react'
import { Archive, Pencil } from 'lucide-react'
import { useSetProjectArchived } from '../lib/queries.js'
import Dialog from './Dialog.jsx'
import ContextLink from './ContextLink.jsx'
import ProjectFormDialog from './ProjectFormDialog.jsx'

export default function ProjectActionLink({ project, canEdit, children, ...props }) {
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const archive = useSetProjectArchived()
  const close = () => { if (!archive.isPending) setRemoving(false) }
  async function remove() {
    try {
      await archive.mutateAsync({ id: project.id, archived: true })
      setRemoving(false)
    } catch { /* Display the mutation error in the dialog. */ }
  }
  const actions = canEdit ? [
    { label: 'Edit project', icon: Pencil, run: () => setEditing(true) },
    ...(!project.archivedAt ? [{ label: 'Remove project…', icon: Archive, danger: true, run: () => { archive.reset(); setRemoving(true) } }] : []),
  ] : []

  return (
    <>
      <ContextLink to={`/projects/${project.id}`} name={project.name} openLabel="Open project" actions={actions} showActions {...props}>
        {children}
      </ContextLink>
      {editing && canEdit && <ProjectFormDialog project={project} onClose={() => setEditing(false)} />}
      {removing && canEdit && <Dialog label="Remove project" className="is-form" onClose={close}>
        <div className="dialog-form">
          <h2>Remove this project?</h2>
          <p className="muted">“{project.name}” will be archived and removed from active project lists. Its issues will be kept. You can restore it in Settings.</p>
          {archive.isError && <p className="inline-error" role="alert">{archive.error.message}</p>}
          <div className="dialog-actions">
            <button type="button" className="button" data-autofocus disabled={archive.isPending} onClick={close}>Cancel</button>
            <button type="button" className="button is-danger" disabled={archive.isPending} onClick={remove}>{archive.isPending ? 'Removing…' : 'Remove project'}</button>
          </div>
        </div>
      </Dialog>}
    </>
  )
}
