const toneColors = {
  accent: 'var(--progress-active)',
  done: 'var(--progress-done)',
  danger: 'var(--danger)',
  todo: 'var(--status-todo)',
  neutral: 'var(--tx)',
}

export default function StatRing({
  value = 0,
  total = 0,
  percent,
  size = 40,
  strokeWidth = 4,
  tone = 'accent',
  center,
  label,
  className,
}) {
  const rawRatio = percent !== undefined
    ? Math.min(100, Math.max(0, percent)) / 100
    : total > 0
      ? Math.min(1, Math.max(0, value / total))
      : 0
  const ratio = rawRatio > 0 ? Math.max(0.06, rawRatio) : 0
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const dash = `${circumference * ratio} ${circumference * (1 - ratio)}`
  const color = toneColors[tone] ?? toneColors.accent
  const accessibleLabel = label ?? (total > 0 ? `${value} of ${total}` : `${Math.round(rawRatio * 100)}%`)

  return (
    <span
      className={className ? `stat-ring ${className}` : 'stat-ring'}
      style={{ '--stat-ring-size': `${size}px`, '--stat-ring-color': color }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={accessibleLabel}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--progress-track)"
          strokeWidth={strokeWidth}
        />
        {ratio > 0 && (
          <circle
            className="stat-ring-arc"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={dash}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      {center !== undefined && (
        <span className="stat-ring-center" aria-hidden="true">{center}</span>
      )}
    </span>
  )
}
