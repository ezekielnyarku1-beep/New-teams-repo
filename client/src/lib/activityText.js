import { formatShortDate, localDay } from './format.js'
import { priorityLabel, statusLabel, typeLabel } from './issueOptions.js'

// Plain-language description of one recorded change, shared by an issue's history and a member's activity feed.
const fieldNames = { type: 'type', progress: 'progress', title: 'title', assignee: 'assignee', project: 'project', cycle: 'cycle', dueDate: 'due date', labels: 'labels', parent: 'parent issue' }
const valueFormatters = { status: statusLabel, priority: priorityLabel, dueDate: formatShortDate, type: typeLabel, progress: value => `${value}%` }

export function describeChange({ field, fromValue, toValue }, target = 'this') {
  if (field === null) return target === 'this' ? 'created the issue' : `created ${target}`
  const on = target === 'this' ? '' : ` on ${target}`
  if (field === 'description') return `edited the description${on}`
  if (field === 'comment') return `edited a comment${on}`
  if (field === 'link') return toValue ? `added the link "${toValue}"${on}` : `removed the link "${fromValue}"${on}`
  if (field === 'attachment') return toValue ? `attached "${toValue}"${on}` : `removed the file "${fromValue}"${on}`
  if (field === 'deleted') return target === 'this' ? 'deleted the issue' : `deleted ${target}`
  const show = value => (valueFormatters[field] ?? String)(value)
  if (field === 'status' && toValue === 'DONE' && target !== 'this') return `completed ${target}`
  if (field === 'status' || field === 'priority') return `changed ${field}${on} from ${show(fromValue)} to ${show(toValue)}`
  const name = fieldNames[field] ?? field
  if (toValue === null) return `removed the ${name}${on}`
  if (fromValue === null) return `set the ${name}${on} to ${show(toValue)}`
  return `changed the ${name}${on} from ${show(fromValue)} to ${show(toValue)}`
}

// "Today", "Yesterday", or a date, for a local YYYY-MM-DD day.
export function dayHeading(day) {
  const date = new Date()
  if (day === localDay(date)) return 'Today'
  date.setDate(date.getDate() - 1)
  if (day === localDay(date)) return 'Yesterday'
  return new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
}

export const startOfToday = () => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
}

// Midnight, local time, at the start of the oldest of the last `days` days (today included).
export function startOfFeed(today, days = 14) {
  const start = new Date(`${today}T00:00:00`)
  start.setDate(start.getDate() - (days - 1))
  return start.toISOString()
}

// "just now", "3h ago", "2d ago".
export function timeAgo(iso) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

// Items in newest-first order, grouped by local day: [[day, items], …].
export function groupByDay(items, dateOf) {
  const days = new Map()
  for (const item of items) {
    const day = localDay(dateOf(item))
    if (!days.has(day)) days.set(day, [])
    days.get(day).push(item)
  }
  return [...days]
}
