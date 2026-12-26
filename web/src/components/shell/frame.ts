// Which frame the screen gets, from the window's size: the phone's tab bar,
// one slim top row for a phone turned sideways, or a computer's sidebar (a
// row across the top in the new look).

import { useMediaQuery } from '../../lib/useMediaQuery'

/**
 * A short screen turned sideways, like a phone in landscape: a bar along the
 * bottom would take too much of the little height, so the tabs move into the
 * slim top row. A rail down the left was tried and took too much of the width
 * the page's own layouts count on. Narrower than 560px it is a tiny window,
 * not a phone, and keeps the tab bar.
 */
export const SHORT_QUERY = '(orientation: landscape) and (max-height: 500px) and (min-width: 560px)'

/** Wide enough for a sidebar beside the page: a computer, or a tablet turned sideways. */
export const SIDEBAR_QUERY = '(min-width: 1024px)'

export type Frame = 'tabbar' | 'short' | 'sidebar' | 'top'

/** The app's look; `horizon` is the new one, on the pages rebuilt in it so far. */
export type Look = 'current' | 'horizon'

/**
 * The frame for this window, kept up to date as it is resized or turned. The
 * new look's pictures run the whole width, so on a computer its tabs sit in a
 * row across the top instead of a sidebar.
 */
export function useFrame(look: Look = 'current'): Frame {
  const short = useMediaQuery(SHORT_QUERY)
  const sidebar = useMediaQuery(SIDEBAR_QUERY)
  // A short window keeps the top row even when wide, since a sidebar's foot would not fit its height.
  if (short) return 'short'
  if (!sidebar) return 'tabbar'
  return look === 'horizon' ? 'top' : 'sidebar'
}
