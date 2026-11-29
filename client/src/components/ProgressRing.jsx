import { createElement as h } from 'react'

// Written with createElement rather than JSX so test/progressRing.test.js can load it in Node without a build step.
// Two arcs over a track: done (green) from the top, then in progress (blue) straight after it.
export default function ProgressRing({ done = 0, inProgress = 0, size = 22, showLabel = true, title }) {
  const donePercent = Math.round(Math.min(100, Math.max(0, done)))
  const activePercent = Math.round(Math.min(100 - donePercent, Math.max(0, inProgress)))
  const radius = size * 0.41
  const circumference = 2 * Math.PI * radius
  const arc = value => `${circumference * value / 100} ${circumference * (1 - value / 100)}`
  const circle = { cx: size / 2, cy: size / 2, r: radius, fill: 'none', strokeWidth: size * 0.18 }
  const label = `${donePercent}% done, ${activePercent}% in progress`
  return h('span', { className: donePercent === 100 ? 'progress-ring is-complete' : 'progress-ring', title: title ?? label },
    h('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': label },
      h('circle', { ...circle, stroke: 'var(--progress-track)' }),
      h('g', { transform: `rotate(-90 ${size / 2} ${size / 2})` },
        h('circle', { ...circle, className: 'progress-ring-active', stroke: 'var(--progress-active)',
          strokeDasharray: arc(activePercent), strokeDashoffset: -circumference * donePercent / 100,
          style: { '--empty-arc': `0 ${circumference}` } }),
        h('circle', { ...circle, className: 'progress-ring-done', stroke: 'var(--progress-done)',
          strokeDasharray: arc(donePercent), style: { '--empty-arc': `0 ${circumference}` } }))),
    showLabel && h('span', { className: 'progress-ring-label', 'aria-hidden': true }, `${donePercent}%`))
}
