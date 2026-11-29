import ProgressRing from './ProgressRing.jsx'
import { progressCaption } from '../lib/progress.js'

export default function ProgressSummary({ progress }) {
  return (
    <span className="progress-summary">
      <ProgressRing done={progress.donePercent} inProgress={progress.inProgressPercent} />
      <span className="progress-summary-caption">{progressCaption(progress)}</span>
    </span>
  )
}
