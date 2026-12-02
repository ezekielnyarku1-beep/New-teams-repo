import { HttpError } from './errors.js'

const readMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

// A per-person limit on changes (every request that is not a read), so one account cannot flood the workspace with
// issues, comments or notifications. Reads are never limited. Counts are kept in memory by each server instance,
// which is enough to stop a runaway script; set WRITE_LIMIT_PER_MINUTE to change the limit.
export function createWriteLimiter({ max = Number(process.env.WRITE_LIMIT_PER_MINUTE) || 300, windowMs = 60000, now = Date.now } = {}) {
  const windows = new Map()

  return (request, response, next) => {
    if (readMethods.has(request.method)) return next()
    const time = now()
    // Forget finished windows now and then, so the map only holds people active in the last minute.
    if (windows.size > 1000) {
      for (const [key, window] of windows) if (time - window.start >= windowMs) windows.delete(key)
    }
    const key = request.user.id
    const window = windows.get(key)
    if (!window || time - window.start >= windowMs) {
      windows.set(key, { start: time, count: 1 })
      return next()
    }
    window.count += 1
    if (window.count > max) {
      response.set('Retry-After', String(Math.ceil((window.start + windowMs - time) / 1000)))
      throw new HttpError(429, 'Too many changes in a short time. Wait a minute and try again.')
    }
    next()
  }
}
