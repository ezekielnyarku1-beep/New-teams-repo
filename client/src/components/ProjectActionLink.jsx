import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { useDeleteProject } from '../lib/queries.js'
import Dialog from './Dialog.jsx'
import ContextLink from './ContextLink.jsx'
import ProjectFormDialog from './ProjectFormDialog.jsx'

export default function ProjectActionLink({ project, canEdit, children, ...props }) {
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const deleteProject = useDeleteProject()
  const close = () => { if (!deleteProject.isPending) setRemoving(false) }
  async function remove() {
    try {
      await deleteProject.mutateAsync(project.id)
      setRemoving(false)
    } catch { /* Display the mutation error in the dialog. */ }
  }
  const actions = canEdit ? [
    { label: 'Edit project', icon: Pencil, run: () => setEditing(true) },
    { label: 'Delete project…', icon: Trash2, danger: true, run: () => { deleteProject.reset(); setRemoving(true) } },
  ] : []

  return (
    <>
      <ContextLink to={`/projects/${project.id}`} name={project.name} openLabel="Open project" actions={actions} showActions {...props}>
        {children}
      </ContextLink>
      {editing && canEdit && <ProjectFormDialog project={project} onClose={() => setEditing(false)} />}
      {removing && canEdit && <Dialog label="Delete project" className="is-form" onClose={close}>
        <div className="dialog-form">
          <h2>Are you sure you want to delete “{project.name}”?</h2>
          <p><strong>This will permanently delete the project. It can’t be undone.</strong></p>
          <p className="muted">Its issues are kept, but they will no longer belong to a project.</p>
          {deleteProject.isError && <p className="inline-error" role="alert">{deleteProject.error.message}</p>}
          <div className="dialog-actions">
            <button type="button" className="button" data-autofocus disabled={deleteProject.isPending} onClick={close}>Cancel</button>
            <button type="button" className="button is-danger" disabled={deleteProject.isPending} onClick={remove}>{deleteProject.isPending ? 'Deleting…' : 'Delete permanently'}</button>
          </div>
        </div>
      </Dialog>}
    </>
  )
}
