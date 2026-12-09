import AuditLogPage from './settings/AuditLogPage.jsx'

// The audit log as a page of the app, for Auditors (see auditInApp in lib/permissions.js). Admins open the same log
// in Settings.
export default function AuditPage() {
  return (
    <div className="audit-page">
      <AuditLogPage />
    </div>
  )
}
