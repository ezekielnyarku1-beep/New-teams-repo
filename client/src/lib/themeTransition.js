// Switches light/dark with a circle of the new theme growing out of the control that was used.
// It animates clip-path on the view-transition snapshot, which the browser runs on the compositor,
// so it stays at full frame rate with nothing to prepare up front.

const duration = 560
const easing = 'cubic-bezier(0.22, 1, 0.36, 1)'
let active = 0

function originOf(element) {
  const rect = element?.getBoundingClientRect()
  if (!rect || (!rect.width && !rect.height)) return { x: window.innerWidth, y: 0 }
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

export function changeTheme(applyTheme, fromElement) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || !document.startViewTransition) {
    applyTheme()
    return
  }
  const { x, y } = originOf(fromElement)
  // Far enough to cover the corner furthest from the origin.
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  const root = document.documentElement
  active++
  root.classList.add('theme-switching')

  // A new switch while one is running skips the old one to its end, so quick changes never jump back.
  const transition = document.startViewTransition(applyTheme)
  transition.ready
    .then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration, easing, pseudoElement: '::view-transition-new(root)' },
      )
    })
    .catch(() => {})
  transition.finished.finally(() => {
    if (--active === 0) root.classList.remove('theme-switching')
  })
}
