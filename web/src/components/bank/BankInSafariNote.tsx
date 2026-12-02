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

  async function copy() {
    await navigator.clipboard.writeText(address).catch(() => undefined)
    setCopied(true)
  }

  return (
    <StepPanel title="Do this in Safari">
      <p className="small">
        Banks like Chase sign you in on their own site. From the Home Screen app that opens in
        Safari, which can't hand you back here, so the sign-in never finishes.
      </p>
      <p className="small">Open Leeway in Safari or on a computer and connect your bank there.</p>
      <div className="row wrap">
        <button type="button" className="btn small" onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy Leeway’s address'}
        </button>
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
