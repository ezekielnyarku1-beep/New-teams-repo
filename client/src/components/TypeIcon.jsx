import { Bug, CircleCheckBig, Sparkles } from 'lucide-react'
import { iconProps } from '../lib/icons.js'

const icons = { FEATURE: Sparkles, BUG: Bug, TASK: CircleCheckBig }

// Hidden from screen readers like the other icons: the type name is always next to it or in the control's label.
export default function TypeIcon({ type }) {
  const Icon = icons[type] ?? CircleCheckBig
  return <Icon {...iconProps} className={`type-icon is-${type}`} />
}
