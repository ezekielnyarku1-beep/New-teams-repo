import { Router } from 'express'
import { prisma } from '../db.js'
import { limitedProjectIds } from '../access.js'
import { accessOf } from '../permissions.js'
import { serializeUser } from '../serializers.js'
import { readBody, readText } from '../validation.js'

export const meRouter = Router()

// The signed-in person, with what they can open and do: from their custom role, or normal member access without one.
function serializeMe(user) {
  return { ...serializeUser(user), access: accessOf(user), limitedToProjects: limitedProjectIds(user) !== null }
}

meRouter.get('/', (request, response) => {
  response.json(serializeMe(request.user))
})

// Everyone can change their own display name. Email and role stay as they are: sign-in and admins own those.
meRouter.patch('/', async (request, response) => {
  const body = readBody(request)
  const name = readText(body.name, 'Name', { max: 80 })
  const updated = await prisma.user.update({ where: { id: request.user.id }, data: { name } })
  response.json(serializeMe({ ...updated, accessRole: request.user.accessRole }))
})
