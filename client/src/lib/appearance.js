import { changeTheme } from './themeTransition.js'

export const appearances = ['system', 'light', 'dark']

const storageKey = 'crewboard-appearance'
// Before the rename to Crewboard the theme was saved under this key; it is still read until a new choice is saved.
const oldStorageKey = 'overview-teams-appearance'
let selectionVersion = 0

const themeOf = appearance => (appearance === 'system'
  ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  : appearance)

// `fromElement` is the control that was used; the new theme grows out of it.
export function changeAppearance(appearance, onApplied, fromElement) {
  const version = ++selectionVersion
  const apply = () => {
    // A rapid second choice can arrive before the first snapshot callback.
    if (version !== selectionVersion) return
    const saved = saveAppearance(appearance)
    onApplied?.(saved)
  }
  // Light to "system" while the system is light looks the same, so there is nothing to animate.
  const current = themeOf(document.documentElement.dataset.appearance ?? 'system')
  if (current === themeOf(appearance)) apply()
  else changeTheme(apply, fromElement)
}

export function getAppearance() {
  try {
    const saved = window.localStorage.getItem(storageKey) ?? window.localStorage.getItem(oldStorageKey)
    if (appearances.includes(saved)) return saved
  } catch {
    return document.documentElement.dataset.appearance ?? 'system'
  }
  return 'system'
}

export function applyAppearance(appearance) {
  document.documentElement.dataset.appearance = appearance
}

export function saveAppearance(appearance) {
  applyAppearance(appearance)
  try {
    window.localStorage.setItem(storageKey, appearance)
  } catch {
    return false
  }
  return true
}
