// Which look a page wears. Horizon is the new one: the owner can pick it for
// the whole app in Settings, like any theme, and then the tabs open the pages
// rebuilt in it (pages/TabPage.tsx). Those pages always wear it, so they can
// be tried beside the current ones, at addresses of their own (/horizon).
// Everything that asks (the frame, the colors on the page) asks here.

import { paths } from '../routes'
import type { Appearance } from './themes'

/** The app's look; `horizon` is the new one. */
export type Look = 'current' | 'horizon'

/** Whether an address is one of the pages rebuilt in the new look. */
export function isRebuilt(pathname: string): boolean {
  return pathname === paths.horizon() || pathname.startsWith(`${paths.horizon()}/`)
}

/** The look a page wears, from the owner's theme and the page's address. */
export function lookAt(theme: Appearance['theme'], pathname: string): Look {
  return theme === 'horizon' || isRebuilt(pathname) ? 'horizon' : 'current'
}

/** Horizon as it was designed, without what the owner chose to go with another theme. */
export const HORIZON: Pick<Appearance, 'theme' | 'accent' | 'font' | 'corners'> = {
  theme: 'horizon',
  accent: 'theme',
  font: 'theme',
  corners: 'theme',
}

/** The appearance to draw a page in: the owner's own, or Horizon's on a page only tried in it. */
export function appearanceAt(appearance: Appearance, pathname: string): Appearance {
  const trying = appearance.theme !== 'horizon' && isRebuilt(pathname)
  return trying ? { ...appearance, ...HORIZON } : appearance
}
