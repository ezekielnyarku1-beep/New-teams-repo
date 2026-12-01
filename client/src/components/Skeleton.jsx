// Grey placeholder shapes shown while a page's data loads, laid out like the page they stand in for so nothing
// jumps when the real content arrives. Screen readers hear "Loading …" once; the shapes themselves are hidden.

const widths = [62, 48, 74, 55, 68, 40, 58, 70]
const widthOf = index => `${widths[index % widths.length]}%`

const Bar = ({ width, className = '' }) => <span className={`skeleton skeleton-line ${className}`} style={width ? { width } : undefined} />
const Dot = ({ size = 16 }) => <span className="skeleton skeleton-dot" style={{ width: size, height: size }} />
// A hollow circle standing in for a progress ring.
const Ring = ({ size = 22 }) => <span className="skeleton skeleton-ring" style={{ width: size, height: size }} />
const Pill = ({ width = 72, round = false }) => <span className={`skeleton skeleton-pill${round ? ' is-round' : ''}`} style={{ width }} />
const times = count => Array.from({ length: count }, (_, index) => index)

// A section title with a small link or count on the right, as on the overview, momentum and audit pages.
const SectionHead = ({ width = '120px' }) => (
  <div className="skeleton-section-head"><Bar className="is-subheading" width={width} /><Bar className="is-small" width="56px" /></div>
)

function Rows({ count = 8, inset = true }) {
  return (
    <div className={`skeleton-rows${inset ? ' is-inset' : ''}`}>
      {times(count).map(index => (
        <div key={index} className="skeleton-row">
          <Dot />
          <Bar className="is-id" />
          <Bar width={widthOf(index)} className="is-grow" />
          <Bar className="is-meta" />
          <Dot size={20} />
        </div>
      ))}
    </div>
  )
}

// Two-line rows with an icon and a date on the right: the overview's priorities.
function List({ count = 5, icon = 16 }) {
  return (
    <div className="skeleton-list">
      {times(count).map(index => (
        <div key={index} className="skeleton-list-item">
          <Dot size={icon} />
          <div className="skeleton-stack is-grow"><Bar width={widthOf(index)} /><Bar width="38%" className="is-small" /></div>
          <Bar className="is-meta" />
        </div>
      ))}
    </div>
  )
}

// The overview's activity: three count pills above two-line rows.
function Activity() {
  return (
    <>
      <div className="skeleton-pills">{[92, 104, 108].map(width => <Pill key={width} width={width} round />)}</div>
      <List count={4} icon={24} />
    </>
  )
}

function PageHeader() {
  return (
    <div className="skeleton-page-header">
      <Bar className="is-title" />
      <span className="skeleton-actions"><Pill width={88} /><Pill width={120} /></span>
    </div>
  )
}

function IssueDetail() {
  return (
    <div className="skeleton-issue">
      <Bar className="is-small" width="12%" />
      <Bar className="is-heading" width="70%" />
      <div className="skeleton-chips">{times(4).map(index => <Pill key={index} width={[96, 80, 110, 70][index]} />)}</div>
      <div className="skeleton-paragraph">{times(4).map(index => <Bar key={index} width={index === 3 ? '45%' : '100%'} />)}</div>
      <Bar className="is-subheading" width="18%" />
      {times(2).map(index => (
        <div key={index} className="skeleton-comment">
          <Dot size={20} />
          <div className="skeleton-stack"><Bar width="30%" /><Bar width={widthOf(index + 2)} /></div>
        </div>
      ))}
    </div>
  )
}

// The overview's project progress: name, team, then a ring with its caption.
function Cards({ count = 3 }) {
  return (
    <div className="skeleton-cards">
      {times(count).map(index => (
        <div key={index} className="skeleton-card">
          <Bar width={widthOf(index)} className="is-strong" />
          <Bar width="35%" className="is-small" />
          <span className="skeleton-ring-row"><Ring size={22} /><Bar width="40%" className="is-small" /></span>
        </div>
      ))}
    </div>
  )
}

function SettingsRows({ count = 4, bare = false }) {
  return (
    <div className={bare ? 'skeleton-settings is-bare' : 'skeleton-settings'}>
      {times(count).map(index => (
        <div key={index} className="skeleton-settings-row">
          <Dot size={24} />
          <div className="skeleton-stack is-grow"><Bar width={widthOf(index)} /><Bar width="35%" className="is-small" /></div>
          <Pill width={84} />
        </div>
      ))}
    </div>
  )
}

// Settings → Audit log: the summary bar, search and filters, then events grouped by day.
function Audit() {
  return (
    <div className="skeleton-audit">
      <div className="skeleton-audit-overview">
        {times(3).map(index => <div key={index} className="skeleton-stack"><Bar className="is-count" /><Bar className="is-small" width="60%" /></div>)}
      </div>
      <div className="skeleton-audit-controls">
        <div className="skeleton-actions"><span className="skeleton skeleton-input is-grow" /><Pill width={132} /></div>
        <div className="skeleton-actions is-wrap">{[84, 116, 70, 124, 96, 96].map((width, index) => <Pill key={index} width={width} round />)}</div>
      </div>
      {times(2).map(group => (
        <div key={group} className="skeleton-section">
          <SectionHead width="90px" />
          <div className="skeleton-panel">
            {times(3).map(index => (
              <div key={index} className="skeleton-panel-row is-top">
                <Dot size={30} />
                <div className="skeleton-stack is-grow">
                  <Bar width={widthOf(group * 3 + index)} />
                  <span className="skeleton-actions is-center"><Dot size={16} /><Bar className="is-small" width="80px" /><span className="skeleton skeleton-pill is-round is-tag" style={{ width: 96 }} /></span>
                </div>
                <Bar className="is-meta" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function Feed() {
  return (
    <div className="skeleton-feed">
      <div className="skeleton-person">
        <Dot size={48} />
        <div className="skeleton-stack"><Bar className="is-heading" width="180px" /><Bar className="is-small" width="120px" /></div>
      </div>
      {times(2).map(group => (
        <div key={group} className="skeleton-feed-day">
          <Bar className="is-small" width="90px" />
          {times(4).map(index => (
            <div key={index} className="skeleton-feed-row"><Dot /><Bar width={widthOf(group * 4 + index)} className="is-grow" /><Bar className="is-meta" /></div>
          ))}
        </div>
      ))}
    </div>
  )
}

// Team momentum: three stats with rings, a row of seven day rings, then people and recent activity side by side.
function Momentum() {
  return (
    <div className="momentum-content skeleton-momentum">
      <div className="skeleton-stack"><Bar className="is-small" width="90px" /><Bar className="is-heading" width="160px" /><Bar className="is-small" width="200px" /></div>
      <div className="skeleton-momentum-band">
        <div className="skeleton-momentum-stats">
          {times(3).map(index => (
            <div key={index} className="skeleton-momentum-stat">
              <Ring size={42} />
              <div className="skeleton-stack"><Bar className="is-small" width="60%" /><Bar className="is-number" /></div>
            </div>
          ))}
        </div>
        <div className="skeleton-momentum-chart">
          <div className="skeleton-section-head"><Bar className="is-small" width="90px" /><Bar className="is-small" width="64px" /></div>
          <div className="skeleton-chart">
            {times(7).map(index => <span key={index} className="skeleton-chart-day"><Ring size={46} /><Bar className="is-small" width="28px" /></span>)}
          </div>
        </div>
      </div>
      <div className="momentum-columns">
        <div className="skeleton-section">
          <SectionHead width="80px" />
          <div className="skeleton-panel">
            {times(5).map(index => (
              <div key={index} className="skeleton-panel-row is-tall">
                <Dot size={32} />
                <div className="skeleton-stack is-grow"><Bar width={widthOf(index)} /><Bar width="30%" className="is-small" /></div>
                <Ring size={28} />
                <Bar className="is-meta" />
              </div>
            ))}
          </div>
        </div>
        <div className="skeleton-section">
          <SectionHead width="130px" />
          <div className="skeleton-panel">
            {times(6).map(index => (
              <div key={index} className="skeleton-panel-row"><Dot size={24} /><Bar width={widthOf(index + 3)} className="is-grow" /><Bar className="is-meta" /></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function Form() {
  return (
    <div className="skeleton-form">
      <Bar className="is-subheading" width="35%" />
      {times(3).map(index => <div key={index} className="skeleton-stack"><Bar className="is-small" width="20%" /><span className="skeleton skeleton-input" /></div>)}
      <span className="skeleton-actions is-end"><Pill width={72} /><Pill width={96} /></span>
    </div>
  )
}

// The whole app while the sign-in is checked: sidebar on the left, a page of rows on the right.
function App() {
  return (
    <div className="skeleton-app">
      <div className="skeleton-app-sidebar">
        <Bar className="is-strong" width="70%" />
        {times(4).map(index => <span key={index} className="sidebar-skeleton-row"><Dot /><Bar width={widthOf(index)} /></span>)}
        <Bar className="is-small" width="40%" />
        {times(3).map(index => <span key={index} className="sidebar-skeleton-row"><Dot /><Bar width={widthOf(index + 4)} /></span>)}
      </div>
      <div className="skeleton-app-main"><PageHeader /><Rows /></div>
    </div>
  )
}

const variants = {
  app: () => <App />,
  rows: props => <Rows {...props} />,
  'rows-compact': props => <Rows count={5} inset={false} {...props} />,
  list: props => <List {...props} />,
  activity: () => <Activity />,
  page: () => <><PageHeader /><Rows /></>,
  issue: () => <IssueDetail />,
  cards: props => <Cards {...props} />,
  settings: props => <SettingsRows {...props} />,
  audit: () => <Audit />,
  profile: () => <SettingsRows count={2} bare />,
  feed: () => <Feed />,
  momentum: () => <Momentum />,
  form: () => <Form />,
}

export default function Skeleton({ variant = 'rows', label = 'content', ...props }) {
  const render = variants[variant] ?? variants.rows
  return (
    <div className={`skeleton-wrap is-${variant}`} role="status">
      <span className="visually-hidden">Loading {label}…</span>
      <div aria-hidden="true">{render(props)}</div>
    </div>
  )
}
