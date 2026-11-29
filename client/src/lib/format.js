const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const dateWithYear = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const dateTime = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

const fromDateString = value => new Date(`${value}T00:00:00Z`)

export const formatShortDate = value => shortDate.format(fromDateString(value))
export const formatDateWithYear = value => dateWithYear.format(fromDateString(value))
export const formatDateTime = value => dateTime.format(new Date(value))
export const formatDateRange = (start, end) => `${formatShortDate(start)} – ${formatShortDate(end)}`

// "1 issue", "3 issues"
export const countOf = (count, word) => `${count} ${count === 1 ? word : `${word}s`}`
export const dayMs = 86400000
// The local calendar day of a timestamp (now by default) as YYYY-MM-DD.
export const localDay = (value = new Date()) => new Date(value).toLocaleDateString('en-CA')
// Like "Nov 29, 2026".
export const formatDayOf = value => formatDateWithYear(localDay(value))
