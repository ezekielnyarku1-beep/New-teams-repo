import { Router } from 'express'
import { prisma } from '../db.js'
import { requirePermission } from '../permissions.js'
import { recordAudit } from '../audit.js'
import { HttpError } from '../errors.js'
import { isId, readBody, readColor, readText } from '../validation.js'

export const labelsRouter = Router()

const labelSelect = { id: true, name: true, color: true }
const readLabelName = value => readText(value, 'Label name', { max: 40 })

labelsRouter.get('/', async (request, response) => {
  response.json(await prisma.label.findMany({ select: labelSelect, orderBy: { name: 'asc' } }))
})

labelsRouter.post('/', requirePermission('labels.manage'), async (request, response) => {
  const body = readBody(request)
  const label = await prisma.$transaction(async tx => {
    const created = await tx.label.create({ data: { name: readLabelName(body.name), color: readColor(body.color) }, select: labelSelect })
    await recordAudit(tx, request.user, 'label.created', `Created label ${created.name}`)
    return created
  })
  response.status(201).json(label)
})

labelsRouter.patch('/:id', requirePermission('labels.manage'), async (request, response) => {
  const body = readBody(request)
  const label = isId(request.params.id) && await prisma.label.findUnique({ where: { id: request.params.id } })
  if (!label) throw new HttpError(404, 'Label not found.')
  const data = {}
  if ('name' in body) data.name = readLabelName(body.name)
  if ('color' in body) data.color = readColor(body.color)
  const [updated] = await prisma.$transaction([
    prisma.label.update({ where: { id: label.id }, data, select: labelSelect }),
    ...(data.name && data.name !== label.name
      ? [recordAudit(prisma, request.user, 'label.renamed', `Renamed label ${label.name} to ${data.name}`)]
      : []),
  ])
  response.json(updated)
})

// Deleting a label takes it off every issue that has it. The issues themselves stay as they are.
labelsRouter.delete('/:id', requirePermission('labels.manage'), async (request, response) => {
  const label = isId(request.params.id) && await prisma.label.findUnique({
    where: { id: request.params.id },
    include: { _count: { select: { issues: true } } },
  })
  if (!label) throw new HttpError(404, 'Label not found.')
  const used = label._count.issues
  const fromIssues = used ? ` (removed from ${used} issue${used === 1 ? '' : 's'})` : ''
  await prisma.$transaction([
    prisma.label.delete({ where: { id: label.id } }),
    recordAudit(prisma, request.user, 'label.deleted', `Deleted label ${label.name}${fromIssues}`),
  ])
  response.status(204).end()
})
