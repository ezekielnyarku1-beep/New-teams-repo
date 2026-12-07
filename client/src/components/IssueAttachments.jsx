import { useId, useRef, useState } from 'react'
import { Link2, Paperclip, X } from 'lucide-react'
import { iconProps } from '../lib/icons.js'
import { useCan, useIssueFiles } from '../lib/queries.js'

// "1.2 MB", "340 KB", "12 bytes".
function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
}

const hostOf = url => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

// Links (designs, documents, pull requests) and files shared on an issue. Anyone who can see the issue can open them;
// people who can edit issues can add and remove them.
export default function IssueAttachments({ issue }) {
  const canEdit = useCan('issue.edit')
  const files = useIssueFiles(issue.identifier)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const fileInput = useRef(null)
  const urlId = useId()
  const titleId = useId()
  const links = issue.links ?? []
  const attachments = issue.attachments ?? []
  const actions = [files.addLink, files.removeLink, files.upload, files.removeAttachment, files.download]
  const error = actions.find(action => action.isError)
  // Each new attempt clears the last one's error, so the message always belongs to what was just tried.
  const run = (action, value, options) => {
    for (const other of actions) other.reset()
    action.mutate(value, options)
  }

  function addLink(event) {
    event.preventDefault()
    const text = url.trim()
    if (!text || files.addLink.isPending) return
    // A link pasted without https:// still works, as people often copy just the address.
    const full = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`
    run(files.addLink, { url: full, title: title.trim() || null }, {
      onSuccess: () => {
        setUrl('')
        setTitle('')
      },
    })
  }

  function attach(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) run(files.upload, file)
  }

  return (
    <section className="issue-section" aria-labelledby={`files-${issue.id}`}>
      <h3 id={`files-${issue.id}`}>
        Links and files
        {links.length + attachments.length > 0 && <span className="relation-count">{links.length + attachments.length}</span>}
      </h3>
      {links.length + attachments.length > 0 ? (
        <ul className="relation-list">
          {links.map(link => (
            <li key={link.id} className="relation-row">
              <Link2 {...iconProps} className="relation-icon" />
              <a href={link.url} target="_blank" rel="noopener noreferrer" className="relation-link" title={link.url}>
                <span className="relation-title">{link.title ?? link.url}</span>
                {link.title && <span className="relation-id">{hostOf(link.url)}</span>}
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>
              {canEdit && (
                <button type="button" className="icon-button" aria-label={`Remove the link ${link.title ?? link.url}`}
                  disabled={files.removeLink.isPending} onClick={() => run(files.removeLink, link.id)}>
                  <X {...iconProps} />
                </button>
              )}
            </li>
          ))}
          {attachments.map(file => (
            <li key={file.id} className="relation-row">
              <Paperclip {...iconProps} className="relation-icon" />
              <button type="button" className="relation-link relation-file" title={`Download ${file.name}`}
                disabled={files.download.isPending && files.download.variables?.id === file.id}
                onClick={() => run(files.download, file)}>
                <span className="relation-title">{file.name}</span>
                <span className="relation-id">{formatSize(file.size)}</span>
              </button>
              {canEdit && (
                <button type="button" className="icon-button" aria-label={`Remove the file ${file.name}`}
                  disabled={files.removeAttachment.isPending} onClick={() => run(files.removeAttachment, file.id)}>
                  <X {...iconProps} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No links or files yet.{canEdit && ' Share designs, documents or deliverables here.'}</p>
      )}
      {canEdit && (
        <>
          <form className="relation-form issue-link-form" onSubmit={addLink}>
            <label htmlFor={urlId} className="visually-hidden">Link</label>
            <input id={urlId} className="input" type="text" inputMode="url" autoComplete="off" value={url} maxLength={2000}
              placeholder="Paste a link, like figma.com/file/…" onChange={event => setUrl(event.target.value)} />
            <label htmlFor={titleId} className="visually-hidden">Link name (optional)</label>
            <input id={titleId} className="input issue-link-name" value={title} maxLength={200}
              placeholder="Name (optional)" onChange={event => setTitle(event.target.value)} />
            <button type="submit" className="button" disabled={!url.trim() || files.addLink.isPending}>
              {files.addLink.isPending ? 'Adding…' : 'Add link'}
            </button>
          </form>
          <div className="issue-file-actions">
            <input ref={fileInput} type="file" className="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={attach} />
            <button type="button" className="button" disabled={files.upload.isPending} onClick={() => fileInput.current?.click()}>
              <Paperclip {...iconProps} />
              {files.upload.isPending ? 'Uploading…' : 'Attach a file'}
            </button>
            <span className="muted">Up to 4 MB</span>
          </div>
        </>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error === files.download ? 'The file could not be downloaded' : 'That did not work'}: {error.error.message}
        </p>
      )}
    </section>
  )
}
