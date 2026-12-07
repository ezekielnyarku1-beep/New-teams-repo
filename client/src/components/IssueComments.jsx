import EmptyState from './EmptyState.jsx'
import { Bubbles } from './EmptyPictures.jsx'
import { useState } from 'react'
import Avatar from './Avatar.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import MentionTextarea, { MentionText } from './MentionTextarea.jsx'
import { formatDateTime } from '../lib/format.js'
import { can, deniedMessage } from '../lib/permissions.js'
import { useAddComment, useCan, useCommentActions, useMe, useTeam } from '../lib/queries.js'

function CommentEditor({ comment, people, actions, onDone }) {
  const [body, setBody] = useState(comment.body)
  const changed = body.trim() && body !== comment.body

  function save(event) {
    event.preventDefault()
    if (!changed) return onDone()
    actions.edit.mutate({ id: comment.id, body }, { onSuccess: onDone })
  }

  return (
    <form className="comment-form comment-edit" onSubmit={save}>
      <label htmlFor={`edit-comment-${comment.id}`} className="visually-hidden">Edit your comment</label>
      <MentionTextarea id={`edit-comment-${comment.id}`} className="input" rows={3} maxLength={5000} value={body} onChange={setBody} people={people}
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) save(event)
          if (event.key === 'Escape') onDone()
        }} />
      {actions.edit.isError && <p className="inline-error" role="alert">{actions.edit.error.message}</p>}
      <div className="comment-edit-actions">
        <button type="button" className="button" onClick={onDone}>Cancel</button>
        <button type="submit" className="button is-primary" disabled={!body.trim() || actions.edit.isPending}>
          {actions.edit.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}

export default function IssueComments({ issue }) {
  const [body, setBody] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const addComment = useAddComment(issue.identifier)
  const actions = useCommentActions(issue.identifier)
  const me = useMe().data
  const people = useTeam(issue.team.key).data?.members ?? []
  const canEdit = useCan('comment.write')

  function submit(event) {
    event.preventDefault()
    if (!body.trim() || addComment.isPending) return
    const submitted = body
    addComment.mutate(submitted, {
      onSuccess: () => setBody(current => current === submitted ? '' : current),
    })
  }

  function closeDelete() {
    setDeleting(null)
    actions.remove.reset()
  }

  return (
    <section className="issue-section" aria-labelledby={`comments-${issue.id}`}>
      <h3 id={`comments-${issue.id}`}>Comments</h3>
      {issue.comments?.length === 0 && <EmptyState illustration={Bubbles} title="No comments yet" description="Start the conversation below." compact />}
      <ul className="comment-list">
        {issue.comments?.map(comment => {
          const own = comment.author.id === me?.id
          const canChangeOwn = own && canEdit
          const canDelete = canChangeOwn || can(me, 'content.moderate')
          return (
            <li key={comment.id} className="comment">
              <div className="comment-head">
                <Avatar name={comment.author.name} />
                <span className="comment-author">{comment.author.name}</span>
                <time className="muted" dateTime={comment.createdAt}>
                  {formatDateTime(comment.createdAt)}
                </time>
                {comment.edited && <span className="muted comment-edited">(edited)</span>}
                {editingId !== comment.id && (canChangeOwn || canDelete) && (
                  <span className="comment-actions">
                    {canChangeOwn && (
                      <button type="button" className="comment-action" onClick={() => setEditingId(comment.id)}>
                        Edit<span className="visually-hidden"> your comment</span>
                      </button>
                    )}
                    {canDelete && (
                      <button type="button" className="comment-action is-danger" onClick={() => setDeleting(comment)}>
                        Delete<span className="visually-hidden"> {own ? 'your' : `${comment.author.name}’s`} comment</span>
                      </button>
                    )}
                  </span>
                )}
              </div>
              {editingId === comment.id
                ? <CommentEditor comment={comment} people={people} actions={actions} onDone={() => { setEditingId(null); actions.edit.reset() }} />
                : <p className="comment-body"><MentionText text={comment.body} people={people} /></p>}
            </li>
          )
        })}
      </ul>
      {!canEdit && <p className="muted" role="note">{deniedMessage('comment.write')}</p>}
      {canEdit && <form className="comment-form" onSubmit={submit}>
        <label htmlFor={`new-comment-${issue.id}`} className="visually-hidden">
          Write a comment
        </label>
        <MentionTextarea
          id={`new-comment-${issue.id}`}
          className="input"
          rows={3}
          maxLength={5000}
          placeholder="Write a comment… Type @ to mention someone"
          value={body}
          onChange={setBody}
          people={people}
          onKeyDown={event => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit(event)
          }}
        />
        {addComment.isError && (
          <p className="inline-error" role="alert">
            The comment was not saved: {addComment.error.message}
          </p>
        )}
        <button type="submit" className="button is-primary" disabled={!body.trim() || addComment.isPending}>
          {addComment.isPending ? 'Saving…' : 'Comment'}
        </button>
      </form>}
      {deleting && (
        <ConfirmDialog
          title="Delete this comment?"
          confirmLabel="Delete comment"
          danger
          pending={actions.remove.isPending}
          error={actions.remove.error}
          onClose={closeDelete}
          onConfirm={() => actions.remove.mutate(deleting.id, { onSuccess: closeDelete })}
        >
          <p>
            {deleting.author.id === me?.id
              ? 'Your comment will be removed. This can’t be undone.'
              : `${deleting.author.name}’s comment will be removed, and the deletion will be recorded in the audit log. This can’t be undone.`}
          </p>
        </ConfirmDialog>
      )}
    </section>
  )
}
