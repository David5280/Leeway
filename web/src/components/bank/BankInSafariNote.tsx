// Shown on the app added to an iPhone's Home Screen before Plaid's window
// opens. Plaid always opens a bank that signs in on its own site (Chase is
// one) in a new tab, and from the Home Screen app that tab is Safari, which
// cannot hand the result back. The app was left on Plaid's blank window and
// the login never saved. In Safari itself, or on a computer, the new tab
// hands back as Plaid expects. Banks that sign in inside Plaid's window still
// work here, so the owner can carry on.

import { useState } from 'react'
import { StepPanel } from './StepPanel'

export function BankInSafariNote({
  onContinue,
  onCancel,
}: {
  onContinue: () => void
  onCancel: () => void
}) {
  const [copied, setCopied] = useState(false)
  const address = window.location.origin

  // The clipboard is missing outside https (a self-hosted Leeway on plain
  // http), so the address also shows on screen to copy by hand.
  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <StepPanel title="Do this in Safari">
      <p className="small">
        Banks like Chase sign you in on their own site. From the Home Screen app that opens in
        Safari, which can't hand you back here, so the sign-in never finishes.
      </p>
      <p className="small">Open Leeway in Safari or on a computer and do it there:</p>
      <p className="small">
        <code style={{ wordBreak: 'break-all', userSelect: 'all' }}>{address}</code>
      </p>
      <div className="row wrap">
        {navigator.clipboard && (
          <button type="button" className="btn small" onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy Leeway’s address'}
          </button>
        )}
        <button type="button" className="btn ghost small" onClick={onContinue}>
          Try here anyway
        </button>
        <button type="button" className="btn ghost small" onClick={onCancel}>
          Not now
        </button>
      </div>
    </StepPanel>
  )
}
