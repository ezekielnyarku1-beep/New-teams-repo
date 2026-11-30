import { Router } from 'express'
import { prisma } from '../db.js'
import { serializeUser } from '../serializers.js'
import { readBody, readText } from '../validation.js'

export const meRouter = Router()

meRouter.get('/', (request, response) => {
  response.json(serializeUser(request.user))
})

// Everyone can change their own display name. Email and role stay as they are: sign-in and admins own those.
meRouter.patch('/', async (request, response) => {
  const body = readBody(request)
  const name = readText(body.name, 'Name', { max: 80 })
  const updated = await prisma.user.update({ where: { id: request.user.id }, data: { name } })
  response.json(serializeUser(updated))
})
