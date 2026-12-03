import express, { Router } from 'express'
import { prisma } from '../db.js'
import { findVisibleIssue } from '../access.js'
import { HttpError } from '../errors.js'
import { attachmentSelect, linkSelect } from '../serializers.js'
import { isId, readBody, readText } from '../validation.js'

// Links and files shared on an issue (designs, documents, deliverables). Anyone who can see the issue can open them;
// adding and removing them counts as editing the issue (see permissions.js), and both show in the issue's history.
export const issueFilesRouter = Router()

export const maxAttachmentBytes = 4 * 1024 * 1024

function readUrl(value) {
  const text = readText(value, 'Link', { max: 2000 })
  let url
  try {
    url = new URL(text)
  } catch {
    throw new HttpError(400, 'Enter a full link, starting with https://')
  }
  // Only web links: other schemes (javascript:, data:, file:) could run code or reach the viewer's own computer.
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new HttpError(400, 'Only web links (https:// or http://) can be added.')
  return url.href
}

const recordHistory = (issueId, actorId, field, change) =>
  prisma.issueActivity.create({ data: { issueId, actorId, field, ...change } })

issueFilesRouter.post('/:identifier/links', async (request, response) => {
  const body = readBody(request)
  const issue = await findVisibleIssue(request.user, request.params.identifier)
  const url = readUrl(body.url)
  const title = body.title === undefined || body.title === null || String(body.title).trim() === ''
    ? null
    : readText(body.title, 'Link name', { max: 200 })
  const [link] = await prisma.$transaction([
    prisma.issueLink.create({ data: { issueId: issue.id, url, title, createdById: request.user.id }, select: linkSelect }),
    recordHistory(issue.id, request.user.id, 'link', { toValue: title ?? url }),
  ])
  response.status(201).json(link)
})

issueFilesRouter.delete('/:identifier/links/:linkId', async (request, response) => {
  const issue = await findVisibleIssue(request.user, request.params.identifier)
  const link = isId(request.params.linkId) && await prisma.issueLink.findFirst({ where: { id: request.params.linkId, issueId: issue.id } })
  if (!link) throw new HttpError(404, 'Link not found.')
  await prisma.$transaction([
    prisma.issueLink.delete({ where: { id: link.id } }),
    recordHistory(issue.id, request.user.id, 'link', { fromValue: link.title ?? link.url }),
  ])
  response.status(204).end()
})

// The file arrives as the raw request body. The browser always sends it as application/octet-stream, so the JSON
// reader never touches it; the real type and name come in X-File-Type and X-File-Name.
issueFilesRouter.post(
  '/:identifier/attachments',
  express.raw({ type: () => true, limit: maxAttachmentBytes }),
  async (request, response) => {
    const issue = await findVisibleIssue(request.user, request.params.identifier)
    const data = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0)
    if (!data.length) throw new HttpError(400, 'Choose a file to attach.')
    let name
    try {
      name = decodeURIComponent(request.get('x-file-name') ?? '')
    } catch {
      name = ''
    }
    name = readText(name.replace(/[\\/]/g, '_'), 'File name', { max: 200 })
    const contentType = /^[\w.+-]+\/[\w.+-]+$/.test(request.get('x-file-type') ?? '') ? request.get('x-file-type') : 'application/octet-stream'
    const [attachment] = await prisma.$transaction([
      prisma.issueAttachment.create({
        data: { issueId: issue.id, name, contentType, size: data.length, data, uploadedById: request.user.id },
        select: attachmentSelect,
      }),
      recordHistory(issue.id, request.user.id, 'attachment', { toValue: name }),
    ])
    response.status(201).json(attachment)
  },
)

// Always sent as a download, never shown inline, so an uploaded HTML or SVG file cannot run in the app's address.
issueFilesRouter.get('/:identifier/attachments/:attachmentId', async (request, response) => {
  const issue = await findVisibleIssue(request.user, request.params.identifier)
  const attachment = isId(request.params.attachmentId)
    && await prisma.issueAttachment.findFirst({ where: { id: request.params.attachmentId, issueId: issue.id } })
  if (!attachment) throw new HttpError(404, 'File not found.')
  response.set({
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(attachment.name)}`,
    'Content-Length': String(attachment.size),
    'Cache-Control': 'private, no-store',
  })
  response.end(Buffer.from(attachment.data))
})

issueFilesRouter.delete('/:identifier/attachments/:attachmentId', async (request, response) => {
  const issue = await findVisibleIssue(request.user, request.params.identifier)
  const attachment = isId(request.params.attachmentId)
    && await prisma.issueAttachment.findFirst({ where: { id: request.params.attachmentId, issueId: issue.id }, select: { id: true, name: true } })
  if (!attachment) throw new HttpError(404, 'File not found.')
  await prisma.$transaction([
    prisma.issueAttachment.delete({ where: { id: attachment.id } }),
    recordHistory(issue.id, request.user.id, 'attachment', { fromValue: attachment.name }),
  ])
  response.status(204).end()
})
