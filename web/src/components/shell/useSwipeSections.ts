// A swipe across a tab's page steps to its next section or the one before
// (sections.ts), the way a finger expects on a phone. It listens to touches
// only, so a mouse dragging text on a computer never changes the page; what
// counts as a swipe is swipe.ts's call. A step pushes the new section, so Back
// returns to the one swiped from.

import { useEffect, type RefObject } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { sectionStep, type Section } from './sections'
import { swipeStep } from './swipe'

/** Fields, widgets, chart readouts and the new look's pictures a finger moves in, never a page swipe. */
const TAKES_INPUT =
  'input, textarea, select, [contenteditable], [role="slider"], [role="dialog"], .chart-hit, .hz-picture'

/** Whether `element` scrolls sideways with room to, so a sweep on it moves it instead. */
function scrollsSideways(element: Element): boolean {
  const { overflowX } = getComputedStyle(element)
  return (
    (overflowX === 'auto' || overflowX === 'scroll') && element.scrollWidth > element.clientWidth
  )
}

/** Whether a touch on `target`, inside `page`, belongs to something with a gesture of its own. */
export function ownGesture(target: EventTarget | null, page: Element): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest(TAKES_INPUT)) return true
  for (let at: Element | null = target; at && at !== page; at = at.parentElement) {
    if (scrollsSideways(at)) return true
  }
  return false
}

/** Steps between `sections` when a finger sweeps across `page`, while `on`. */
export function useSwipeSections(
  page: RefObject<HTMLElement | null>,
  sections: readonly Section[] | undefined,
  on: boolean,
) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => {
    const element = page.current
    if (!element || !sections || !on) return
    let start: { x: number; y: number; own: boolean } | null = null
    const begin = (event: TouchEvent) => {
      const touch = event.touches[0]
      // A second finger is a pinch, never a swipe.
      start =
        touch && event.touches.length === 1
          ? { x: touch.clientX, y: touch.clientY, own: ownGesture(event.target, element) }
          : null
    }
    const end = (event: TouchEvent) => {
      const touch = event.changedTouches[0]
      if (!start || !touch) return
      const step = swipeStep({
        startX: start.x,
        startY: start.y,
        endX: touch.clientX,
        endY: touch.clientY,
        width: window.innerWidth,
        onOwnGesture: start.own,
      })
      start = null
      const next = step === 0 ? null : sectionStep(sections, pathname, step)
      if (next) navigate(next.to)
    }
    // Passive: reading a touch never holds up the page's own scrolling.
    element.addEventListener('touchstart', begin, { passive: true })
    element.addEventListener('touchend', end, { passive: true })
    return () => {
      element.removeEventListener('touchstart', begin)
      element.removeEventListener('touchend', end)
    }
  }, [page, sections, on, pathname, navigate])
}
