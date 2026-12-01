import { prisma } from '../src/db.js'

// npm run make-admin -- you@example.com          → admin
// npm run make-super-admin -- you@example.com    → super admin (the only role that can manage admins)
const args = process.argv.slice(2)
const superAdmin = args.includes('--super')
const email = args.find(arg => !arg.startsWith('--'))?.trim().toLowerCase()
const command = superAdmin ? 'make-super-admin' : 'make-admin'
const roleName = superAdmin ? 'a super admin' : 'an admin'

try {
  if (!email) {
    throw new Error(`Write the email after the command, like this: npm run ${command} -- you@example.com`)
  }
  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) {
    throw new Error(`No user with the email ${email}. Sign in to the app once with that email, then run this again.`)
  }
  await prisma.user.update({ where: { id: user.id }, data: { role: superAdmin ? 'SUPER_ADMIN' : 'ADMIN' } })
  console.log(`${user.name} (${email}) is now ${roleName}.`)
} finally {
  await prisma.$disconnect()
}
