// Ask Leeway's button, wearing the logo, one tap away on every screen and
// never over what is on it. Where it sits goes by the frame (shell/frame.ts):
//   - a phone: the last item of the tab bar, named Ask;
//   - a phone turned sideways, or a computer: a round button in the bottom
//     right corner, in a strip the page keeps clear for it (styles/ask.css).
// Pressed, it opens the box (AskBox.tsx) out of that corner. When the box
// closes, the logo spins back into place and focus comes back to the button.

import { useEffect, useRef, useState } from 'react'
import { Logo } from '../ui'
import type { AskControls } from './AskProvider'

/** The button's look in each spot: its class, and the logo's size in pixels. */
const SPOTS = {
  bar: { className: 'tab ask-tab', logo: 22 },
  corner: { className: 'ask-corner', logo: 36 },
}

export function AskButton({ ask, spot }: { ask: AskControls; spot: keyof typeof SPOTS }) {
  const button = useRef<HTMLButtonElement>(null)
  const { boxOpen, claimRefocus } = ask
  const returns = useReturns(boxOpen)
  const { className, logo } = SPOTS[spot]

  // Focus comes back once the box closes; also on a new page's button, after a link in an answer.
  useEffect(() => {
    if (!boxOpen && claimRefocus()) button.current?.focus()
  }, [boxOpen, claimRefocus])

  return (
    <button
      ref={button}
      type="button"
      className={className}
      aria-label="Ask Leeway"
      aria-haspopup="dialog"
      aria-expanded={boxOpen}
      data-ask-button
      onClick={() => (boxOpen ? ask.close() : ask.open())}
    >
      {/* A new key each time the box closes restarts the logo's spin back into place. */}
      <span className="ask-logo" key={returns} data-spin={returns > 0}>
        <Logo size={logo} />
      </span>
      {spot === 'bar' && <span>Ask</span>}
    </button>
  )
}

/** Whether a press landed on the button, which closes the box itself. */
export function onAskButton(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-ask-button]') !== null
}

/** How many times the box has closed since this button appeared; the first open never counts. */
function useReturns(boxOpen: boolean): number {
  const [returns, setReturns] = useState(0)
  const [wasOpen, setWasOpen] = useState(boxOpen)
  // Counted while rendering, as React suggests for state that follows a prop.
  if (wasOpen !== boxOpen) {
    setWasOpen(boxOpen)
    if (!boxOpen) setReturns(returns + 1)
  }
  return returns
}
