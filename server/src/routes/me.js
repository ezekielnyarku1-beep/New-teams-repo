import { Router } from 'express'
import { prisma } from '../db.js'
import { permissionsOf } from '../permissions.js'
import { serializeUser } from '../serializers.js'
import { readBody, readText } from '../validation.js'

export const meRouter = Router()

// The signed-in person, with everything their role lets them do: the screens show and hide things from this list.
const serializeMe = user => ({ ...serializeUser(user), permissions: permissionsOf(user) })

meRouter.get('/', (request, response) => {
  response.json(serializeMe(request.user))
})

// Everyone can change their own display name. Email and role stay as they are: sign-in and admins own those.
meRouter.patch('/', async (request, response) => {
  const body = readBody(request)
  const name = readText(body.name, 'Name', { max: 80 })
  const updated = await prisma.user.update({ where: { id: request.user.id }, data: { name } })
  response.json(serializeMe({ ...updated, role: request.user.role, permissions: request.user.permissions }))
})
