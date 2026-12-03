import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/db.js'
import { calculateProgress } from '../src/progress.js'
import { clientOrigin, createFixtures, desMember, engMember, resetDatabase, startServer } from './helpers.js'

let server
let baseUrl

before(async () => {
  server = await startServer()
  baseUrl = server.baseUrl
})

beforeEach(async () => {
  await resetDatabase()
  await createFixtures()
})

after(async () => {
  await server.close()
  await prisma.$disconnect()
})

async function newIssue(body = {}) {
  const created = await server.call('POST', '/api/issues', { as: engMember, body: { teamKey: 'ENG', title: 'Design login', status: 'TODO', ...body } })
  assert.equal(created.status, 201)
  return created.body
}
const detail = (identifier, as = engMember) => server.call('GET', `/api/issues/${identifier}`, { as })

test('issues have a type: Task by default, Feature or Bug when chosen, and changes are in the history', async () => {
  const plain = await newIssue()
  assert.equal(plain.type, 'TASK')
  const bug = await newIssue({ type: 'BUG' })
  assert.equal(bug.type, 'BUG')
  assert.equal((await server.call('POST', '/api/issues', { as: engMember, body: { teamKey: 'ENG', title: 'x', status: 'TODO', type: 'EPIC' } })).status, 400)

  const changed = await server.call('PATCH', `/api/issues/${plain.identifier}`, { as: engMember, body: { type: 'FEATURE' } })
  assert.equal(changed.body.type, 'FEATURE')
  const history = (await detail(plain.identifier)).body.activity.filter(entry => entry.field === 'type')
  assert.deepEqual(history.map(entry => [entry.fromValue, entry.toValue]), [['TASK', 'FEATURE']])
})

test('"In review" is a status, and counts as in progress, not done', async () => {
  const issue = await newIssue()
  const moved = await server.call('PATCH', `/api/issues/${issue.identifier}`, { as: engMember, body: { status: 'IN_REVIEW' } })
  assert.equal(moved.status, 200)
  assert.equal(moved.body.status, 'IN_REVIEW')
  const progress = calculateProgress({ TODO: 1, IN_PROGRESS: 1, IN_REVIEW: 1, DONE: 1 })
  assert.equal(progress.inProgressCount, 2)
  assert.equal(progress.donePercent, 25)
  assert.equal(progress.inProgressPercent, 50)
})

test('links: only web links, shown on the issue, removable, and both steps are in the history', async () => {
  const issue = await newIssue()
  for (const bad of ['javascript:alert(1)', 'not a link', 'ftp://files.example.com/a', '']) {
    const refused = await server.call('POST', `/api/issues/${issue.identifier}/links`, { as: engMember, body: { url: bad } })
    assert.equal(refused.status, 400, bad)
  }
  const added = await server.call('POST', `/api/issues/${issue.identifier}/links`, { as: engMember, body: { url: 'https://www.figma.com/file/abc', title: 'Login design' } })
  assert.equal(added.status, 201)
  assert.equal(added.body.title, 'Login design')
  assert.equal(added.body.createdBy.name, 'Eng Person')
  const untitled = await server.call('POST', `/api/issues/${issue.identifier}/links`, { as: engMember, body: { url: 'https://example.com/spec', title: '  ' } })
  assert.equal(untitled.body.title, null)

  let page = await detail(issue.identifier)
  assert.deepEqual(page.body.links.map(link => link.url), ['https://www.figma.com/file/abc', 'https://example.com/spec'])

  assert.equal((await server.call('DELETE', `/api/issues/${issue.identifier}/links/${added.body.id}`, { as: engMember })).status, 204)
  page = await detail(issue.identifier)
  assert.deepEqual(page.body.links.map(link => link.url), ['https://example.com/spec'])
  const history = page.body.activity.filter(entry => entry.field === 'link').map(entry => [entry.fromValue, entry.toValue])
  assert.deepEqual(history, [[null, 'Login design'], [null, 'https://example.com/spec'], ['Login design', null]])

  // People outside the team cannot see or touch them.
  assert.equal((await server.call('POST', `/api/issues/${issue.identifier}/links`, { as: desMember, body: { url: 'https://x.example' } })).status, 404)
})

async function upload(identifier, { name, type, bytes, as = engMember }) {
  const response = await fetch(`${baseUrl}/api/issues/${identifier}/attachments`, {
    method: 'POST',
    headers: { 'x-test-user': as, 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(name), 'X-File-Type': type, Origin: clientOrigin },
    body: bytes,
  })
  return { status: response.status, body: await response.json().catch(() => null) }
}

test('attachments: upload, list without contents, download as a file, and remove', async () => {
  const issue = await newIssue()
  const bytes = Buffer.from('%PDF-1.4 hello world')
  const added = await upload(issue.identifier, { name: 'Mock-up v2 ü.pdf', type: 'application/pdf', bytes })
  assert.equal(added.status, 201)
  assert.equal(added.body.name, 'Mock-up v2 ü.pdf')
  assert.equal(added.body.size, bytes.length)
  assert.equal(added.body.contentType, 'application/pdf')
  assert.equal('data' in added.body, false)

  const page = await detail(issue.identifier)
  assert.deepEqual(page.body.attachments.map(file => file.name), ['Mock-up v2 ü.pdf'])
  assert.equal('data' in page.body.attachments[0], false)

  const download = await fetch(`${baseUrl}/api/issues/${issue.identifier}/attachments/${added.body.id}`, { headers: { 'x-test-user': engMember } })
  assert.equal(download.status, 200)
  assert.match(download.headers.get('content-disposition'), /^attachment;/)
  assert.equal(download.headers.get('content-type'), 'application/octet-stream')
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes)

  const outsider = await fetch(`${baseUrl}/api/issues/${issue.identifier}/attachments/${added.body.id}`, { headers: { 'x-test-user': desMember } })
  assert.equal(outsider.status, 404)

  assert.equal((await server.call('DELETE', `/api/issues/${issue.identifier}/attachments/${added.body.id}`, { as: engMember })).status, 204)
  assert.deepEqual((await detail(issue.identifier)).body.attachments, [])
  const history = (await detail(issue.identifier)).body.activity.filter(entry => entry.field === 'attachment').map(entry => [entry.fromValue, entry.toValue])
  assert.deepEqual(history, [[null, 'Mock-up v2 ü.pdf'], ['Mock-up v2 ü.pdf', null]])
})

test('attachments: empty files, files over 4 MB and missing names are refused; odd types are stored safely', async () => {
  const issue = await newIssue()
  assert.equal((await upload(issue.identifier, { name: 'empty.txt', type: 'text/plain', bytes: Buffer.alloc(0) })).status, 400)
  assert.equal((await upload(issue.identifier, { name: 'big.bin', type: 'application/octet-stream', bytes: Buffer.alloc(4 * 1024 * 1024 + 1) })).status, 413)
  assert.equal((await upload(issue.identifier, { name: '', type: 'text/plain', bytes: Buffer.from('x') })).status, 400)
  const odd = await upload(issue.identifier, { name: '../../evil.html', type: 'text/html"; x=1', bytes: Buffer.from('<script>1</script>') })
  assert.equal(odd.status, 201)
  assert.equal(odd.body.name, '.._.._evil.html')
  assert.equal(odd.body.contentType, 'application/octet-stream')
})
