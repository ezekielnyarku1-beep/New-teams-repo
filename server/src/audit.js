// Records an admin action for Settings → Audit log. `db` is prisma or a transaction, so the entry is saved
// together with the change it describes.
export function recordAudit(db, actor, action, summary) {
  return db.auditEntry.create({ data: { actorId: actor.id, action, summary } })
}
