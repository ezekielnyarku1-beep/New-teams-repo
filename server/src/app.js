import { enforcePermissions } from './permissions.js'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { loadAccessRole, rejectDeactivated } from './access.js'
import { createWriteLimiter } from './rateLimit.js'
import { adminRouter } from './routes/admin.js'
import { errorHandler, notFoundHandler } from './errors.js'
import { issuesRouter } from './routes/issues.js'
import { issueFilesRouter } from './routes/issueFiles.js'
import { labelsRouter } from './routes/labels.js'
import { meRouter } from './routes/me.js'
import { notificationsRouter } from './routes/notifications.js'
import { activityRouter } from './routes/activity.js'
import { peopleRouter } from './routes/people.js'
import { projectsRouter } from './routes/projects.js'
import { rolesRouter } from './routes/roles.js'
import { teamsRouter } from './routes/teams.js'
import { usersRouter } from './routes/users.js'
import { workspaceRouter } from './routes/workspace.js'

export function createApp({ clientOrigin, authenticate, writeLimiter = createWriteLimiter() }) {
  const app = express()

  app.use(helmet())
  app.use(cors({ origin: clientOrigin }))

  app.get('/api/health', (request, response) => {
    response.json({ status: 'ok' })
  })

  app.use('/api', express.json({ limit: '100kb' }), authenticate, rejectDeactivated, loadAccessRole, writeLimiter, enforcePermissions)
  app.use('/api/me', meRouter)
  app.use('/api/roles', rolesRouter)
  app.use('/api/teams', teamsRouter)
  app.use('/api/projects', projectsRouter)
  app.use('/api/issues', issuesRouter)
  app.use('/api/issues', issueFilesRouter)
  app.use('/api/labels', labelsRouter)
  app.use('/api/users', usersRouter)
  app.use('/api/workspace', workspaceRouter)
  app.use('/api/notifications', notificationsRouter)
  app.use('/api/activity', activityRouter)
  app.use('/api/people', peopleRouter)
  app.use('/api/admin', adminRouter)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
