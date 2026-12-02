import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client.ts'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error('DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.')
}

// Opening a connection to the database costs about a second (secure handshake and sign-in over the network), while a
// query on an open one takes about a tenth of that. The driver's default closes idle connections after 10 seconds,
// so any click after a short pause paid that second again, once for each request on the page. Keeping idle
// connections for 5 minutes makes clicks fast after a pause too.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, idleTimeoutMillis: 5 * 60 * 1000, max: 10 }),
})
