import ProgressRing from './ProgressRing.jsx'
import { progressCaption } from '../lib/progress.js'

// A progress ring with its counts underneath, for project and cycle summaries and the overview cards.
export default function ProgressSummary({ progress }) {
  return (
    <span className="progress-summary">
      <ProgressRing done={progress.donePercent} inProgress={progress.inProgressPercent} />
      <span className="progress-summary-caption">{progressCaption(progress)}</span>
    </span>
  )
}
