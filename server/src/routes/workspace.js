import { Router } from 'express'
import { prisma } from '../db.js'
import { requirePermission } from '../permissions.js'
import { recordAudit } from '../audit.js'
import { readBody, readText } from '../validation.js'

export const workspaceRouter = Router()

const workspaceId = 1
const defaultName = 'My workspace'

workspaceRouter.get('/', async (request, response) => {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } })
  response.json({ name: workspace?.name ?? defaultName })
})

// Workspace-wide settings need workspace.manage, which only owners have.
workspaceRouter.patch('/', requirePermission('workspace.manage'), async (request, response) => {
  const name = readText(readBody(request).name, 'Workspace name', { max: 60 })
  const before = await prisma.workspace.findUnique({ where: { id: workspaceId } })
  const workspace = await prisma.workspace.upsert({
    where: { id: workspaceId },
    create: { id: workspaceId, name },
    update: { name },
  })
  if (before?.name !== name) await recordAudit(prisma, request.user, 'workspace.renamed', `Renamed the workspace to ${name}`)
  response.json({ name: workspace.name })
})
