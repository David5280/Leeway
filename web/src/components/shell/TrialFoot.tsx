// The foot of every page while the new look is only being tried (lib/look.ts):
// one press makes it the owner's Leeway, and a link opens the same page as it
// is now. Settings > Look changes it back. Not there outside the trial.

import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useSavingSettings, useUpdateSettings } from '../../api/settings'
import { useApp } from '../../lib/app'
import { HORIZON } from '../../lib/look'
import { useTrying } from '../../lib/useLook'
import { paths } from '../../routes'

/** Opens an address outside the trial, where the router starts anew. An object, so a test can stand in for it. */
export const leaveTrial = { to: (address: string) => window.location.replace(address) }

export function TrialFoot() {
  const trying = useTrying()
  const { pathname } = useLocation()
  // Chat fills the screen to its last line.
  return trying && pathname !== paths.chat() ? <Foot /> : null
}

function Foot() {
  const { settings } = useApp()
  const { mutate, error } = useUpdateSettings()
  const saving = useSavingSettings()
  const { pathname, search, hash } = useLocation()
  // The same page without the trial's part of the address, as the router leaves that out.
  const here = pathname + search + hash
  // Once it is their look, there is nothing left to try: the page goes on at its
  // own address. A new look shows before it is saved, and leaving would cut that short.
  const theirs = settings.appearance.theme === HORIZON.theme && !saving
  useEffect(() => {
    if (theirs) leaveTrial.to(here)
  }, [theirs, here])
  if (theirs) return null
  return (
    <div className="hz hz-foot">
      <button
        type="button"
        className="hz-button"
        disabled={saving}
        onClick={() => mutate({ appearance: HORIZON })}
      >
        Make this my Leeway
      </button>
      <span>You can change back any time in Settings.</span>
      {/* A plain link: it leaves the trial, which only a fresh start of the router can. */}
      <a href={here} className="hz-link">
        Open the current page
      </a>
      {error && <span role="alert">That didn’t save. {error.message}</span>}
    </div>
  )
}
