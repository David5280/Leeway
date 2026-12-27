// Which look the app wears. Horizon is the new one: the owner can pick it for
// good in Settings, like any theme, or try the whole app in it first at the
// same addresses with /horizon in front (TRIAL). There the router itself
// starts at /horizon (main.tsx), so every link keeps to the trial and nothing
// is stored. Everything that asks (the pages, the frame, the colors) asks here.

import { TRIAL } from '../routes'
import type { Appearance } from './themes'

/** The app's look; `horizon` is the new one. */
export type Look = 'current' | 'horizon'

/** Where the router starts for an address the app is opened at: in the trial, or not. */
export function routerBase(pathname: string): string {
  return pathname === TRIAL || pathname.startsWith(`${TRIAL}/`) ? TRIAL : '/'
}

/** The look worn, from the owner's theme and whether they are trying the new one. */
export function lookOf(theme: Appearance['theme'], trying: boolean): Look {
  return theme === 'horizon' || trying ? 'horizon' : 'current'
}

/** Horizon as it was designed, without what the owner chose to go with another theme. */
export const HORIZON: Pick<Appearance, 'theme' | 'accent' | 'font' | 'corners'> = {
  theme: 'horizon',
  accent: 'theme',
  font: 'theme',
  corners: 'theme',
}

/** The appearance to draw the app in: the owner's own, or Horizon's while it is only tried. */
export function appearanceIn(appearance: Appearance, trying: boolean): Appearance {
  return trying && appearance.theme !== 'horizon' ? { ...appearance, ...HORIZON } : appearance
}
