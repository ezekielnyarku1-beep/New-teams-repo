import { prisma } from './db.js'
import { calculateProgress } from './progress.js'

// `projectIds` limits the count to issues in those projects, for a member whose role only lets them see those.
export async function loadProgress(groupField, ids, projectIds = null) {
  const rows = await prisma.issue.groupBy({
    by: [groupField, 'status'],
    where: { [groupField]: { in: ids }, ...(projectIds && { projectId: { in: projectIds } }) },
    _count: { _all: true },
  })

  const countsById = new Map(ids.map(id => [id, {}]))
  for (const row of rows) {
    countsById.get(row[groupField])[row.status] = row._count._all
  }
  return new Map([...countsById].map(([id, counts]) => [id, calculateProgress(counts)]))
}
