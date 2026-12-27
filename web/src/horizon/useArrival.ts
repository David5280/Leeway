// Brings a part of a page into view for a link that points straight at it. A
// page here is drawn once its answers are in, long after the browser looked for
// the address's #part, so the part itself does it when it is first drawn.

import { useCallback } from 'react'
import { useLocation } from 'react-router-dom'

/** The parts another page links to, each by the #part of its address. */
export const PARTS = {
  usualMonth: '#usual-month',
  closer: '#closer',
  bigThings: '#big-things',
} as const

/** A ref for the part's own element, which also wears .hz-arrive to clear what sticks above it. */
export function useArrival(part: (typeof PARTS)[keyof typeof PARTS]) {
  const arriving = useLocation().hash === part
  return useCallback(
    (element: HTMLElement | null) => {
      if (arriving) element?.scrollIntoView()
    },
    [arriving],
  )
}
