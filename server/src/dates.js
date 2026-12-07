const dayInMs = 86400000

export const addDays = (date, days) => new Date(date.getTime() + days * dayInMs)

// Midnight UTC today, the boundary the server uses for "today".
export function startOfTodayUtc() {
  return new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`)
}
