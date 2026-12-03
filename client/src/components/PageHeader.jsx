// `before` (optional) sits in front of the title, such as a back arrow.
export default function PageHeader({ title, meta, children, progress, before }) {
  return (
    <header className="page-header">
      <div className="page-header-title">
        {before}
        <h1>{title}</h1>
        {meta && <span className="page-header-meta">{meta}</span>}
      </div>
      {progress}
      {children && <div className="page-header-actions">{children}</div>}
    </header>
  )
}
