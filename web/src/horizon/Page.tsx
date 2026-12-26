// What every page in the new look shares around its content: how wide a
// screen has to be for its widest layout, how a page says it could not be
// read, and the way back to the page it will replace.

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useUpdateSettings } from '../api/settings'
import { useApp } from '../lib/app'
import { HORIZON } from '../lib/look'

/** A computer, where a picture's parts sit side by side (horizon.css). */
export const WIDE = '(min-width: 1080px)'

export const Problem = ({ children }: { children: ReactNode }) => (
  <p className="hz-say" role="alert">
    {children}
  </p>
)

/** Puts the whole app in the look of this page; Settings > Look changes it back. */
function WearEverywhere() {
  const { settings } = useApp()
  const { mutate, error } = useUpdateSettings()
  if (settings.appearance.theme === HORIZON.theme) return null
  return (
    <>
      <button type="button" className="hz-link" onClick={() => mutate({ appearance: HORIZON })}>
        Use this look on every page
      </button>
      {error && <span role="alert">That didn’t save. {error.message}</span>}
    </>
  )
}

/** The foot of a page still being built, with the way to the one it will replace. */
export const Foot = ({ to, children }: { to: string; children: ReactNode }) => (
  <p className="hz-foot">
    {children}
    <Link to={to} className="hz-link">
      Open the current one
    </Link>
    <WearEverywhere />
  </p>
)
