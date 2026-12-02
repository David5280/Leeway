// The bank sign-in on the app added to an iPhone's Home Screen.
//
// Plaid's own window opens banks like Chase in a new tab, and from the Home
// Screen app that tab is Safari, which can never hand the result back: the
// app was left on a blank screen and the login never saved. So there the
// sign-in runs on Plaid's hosted page, opened in Safari from here. Plaid keeps
// the result, and when the owner comes back the app asks the server for it
// (hosted_bank_login), then saves it just as the window would have.

import { useEffect, useRef, useState } from 'react'
import { call, type Output } from '../../api/client'
import type { PickedLink } from './linking'
import { StepPanel } from './StepPanel'

/** How often to ask while the app is on screen, since iOS does not always say it came back. */
const ASK_EVERY_MS = 3000

interface Outcomes {
  success: (link: PickedLink | null) => void
  exit: () => void
  finished?: () => void
}

export function HostedSignIn({
  token,
  url,
  onSuccess,
  onExit,
  onFinishedElsewhere,
}: {
  token: string
  url: string
  onSuccess: (link: PickedLink | null) => void
  onExit: () => void
  onFinishedElsewhere?: () => void
}) {
  const [opened, setOpened] = useState(false)
  // Nothing to ask Plaid about until the page has been opened.
  useHostedResult(opened ? token : null, {
    success: onSuccess,
    exit: onExit,
    finished: onFinishedElsewhere,
  })
  return (
    <StepPanel title={opened ? 'Finish in Safari' : 'Sign in to your bank'}>
      <p className="small">
        {opened
          ? 'When your bank says you’re all set, come back here. Leeway picks it up on its own.'
          : 'Your bank’s sign-in opens in Safari. Finish it there, then come back here.'}
      </p>
      <div className="row wrap">
        {/* A link, not a script, so iOS opens it from a tap without blocking it. */}
        <a
          className="btn primary small"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setOpened(true)}
        >
          {opened ? 'Open it again' : 'Open bank sign-in'}
        </a>
        <button type="button" className="btn ghost small" onClick={onExit}>
          Cancel
        </button>
      </div>
    </StepPanel>
  )
}

/**
 * While the app is on screen, asks how the sign-in on the hosted page of
 * `token` went: when the owner comes back, and every few seconds after. One
 * question at a time; a failed one changes nothing, and the next one asks
 * again. Stops at the first answer that is not "still going".
 */
function useHostedResult(token: string | null, on: Outcomes) {
  // The callbacks change every render; kept in a ref so a re-render never drops an answer.
  const latest = useRef(on)
  useEffect(() => {
    latest.current = on
  })
  useEffect(() => {
    if (!token) return
    const linkToken = token
    let asking = false
    let closed = false
    async function check() {
      if (document.visibilityState !== 'visible') {
        // A question cut off when iOS put the app away may never come back; ask afresh next time.
        asking = false
        return
      }
      if (asking || closed) return
      asking = true
      const answer = await call('hosted_bank_login', { linkToken }).catch(() => null)
      asking = false
      if (closed || !answer || answer.status === 'waiting') return
      closed = true
      settle(answer, latest.current)
    }
    const timer = window.setInterval(() => void check(), ASK_EVERY_MS)
    const events = ['focus', 'pageshow'] as const
    document.addEventListener('visibilitychange', check)
    for (const event of events) window.addEventListener(event, check)
    return () => {
      closed = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      for (const event of events) window.removeEventListener(event, check)
    }
  }, [token])
}

/** Hands a final answer on: linked or repaired saves it; saved elsewhere or closed ends the step. */
function settle(answer: Output<'hosted_bank_login'>, on: Outcomes) {
  if (answer.status === 'linked') on.success(answer.link)
  else if (answer.status === 'reconnected') on.success(null)
  else if (answer.status === 'saved') (on.finished ?? on.exit)()
  else on.exit()
}
