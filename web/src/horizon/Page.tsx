// What every page in the new look shares around its content: how wide a
// screen has to be for its widest layout, how a page says it could not be
// read, its tab's sections, and the press that makes the new pages the tabs.

import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useUpdateSettings } from '../api/settings'
import { useApp } from '../lib/app'
import { HORIZON, isRebuilt } from '../lib/look'
import type { Sections } from '../components/shell/sections'

/** A computer, where a picture's parts sit side by side (horizon.css). */
export const WIDE = '(min-width: 1080px)'

export const Problem = ({ children }: { children: ReactNode }) => (
  <p className="hz-say" role="alert">
    {children}
  </p>
)

/**
 * The foot of a new page while it is only being tried: one press makes the
 * new pages the owner's tabs and puts every other page in the same look.
 * Settings > Look changes it back. Once they are the tabs, nothing is left to say.
 */
export function Foot({ to }: { to: string }) {
  const { settings } = useApp()
  const { mutate, error } = useUpdateSettings()
  if (settings.appearance.theme === HORIZON.theme) return null
  return (
    <div className="hz hz-foot">
      <button type="button" className="hz-button" onClick={() => mutate({ appearance: HORIZON })}>
        Make this my Leeway
      </button>
      <span>You can change back any time in Settings.</span>
      <Link to={to} className="hz-link">
        Open the current page
      </Link>
      {error && <span role="alert">That didn’t save. {error.message}</span>}
    </div>
  )
}

/** A tab's sections on its rebuilt page once it is the tab; while tried at its own address, none. */
export function useSectionsHere(sections: Sections): Sections | undefined {
  return isRebuilt(useLocation().pathname) ? undefined : sections
}
