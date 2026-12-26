// Ask Leeway's box: the conversation in a good-sized box in the bottom right
// corner, by its button (AskButton.tsx). Its header names the conversation,
// leads to past ones and closes the box; the conversation scrolls above the
// question field.
//
// It is not modal: the page under it stays in view and usable, with no dim
// layer and no scroll lock. A press outside it, Escape, its close button or
// Ask Leeway's own button shrinks it back into the corner (so does following
// a link in an answer, pages/chat/AnswerText.tsx). Closing never stops an answer on its way.

import { useEffect } from 'react'
import { ChatThread } from '../../pages/chat/ChatThread'
import { Icon, Logo } from '../ui'
import { onAskButton } from './AskButton'
import type { AskControls } from './AskProvider'
import { takesFocus, useOutsidePress } from './useOutsidePress'
import { usePresence } from './usePresence'

/** How long the box takes to swing back into its corner, in milliseconds; styles/askMotion.css matches it. */
const BOX_EXIT_MS = 200

/** What the empty field says, naming the screen: "Ask about Plan". */
export function askPrompt(screen: string): string {
  return `Ask about ${screen}`
}

/** The box while it is open, and for the moment it takes to leave once closed. */
export function AskBox({ ask }: { ask: AskControls }) {
  const { mounted, leaving } = usePresence(ask.boxOpen, BOX_EXIT_MS)
  return mounted ? <Box ask={ask} leaving={leaving} /> : null
}

function Box({ ask, leaving }: { ask: AskControls; leaving: boolean }) {
  const outside = useOutsidePress(!leaving, (target) => {
    // The button closes the box on its own click; closed here first, that click would open it again.
    if (onAskButton(target)) return
    // A press on something that takes focus (a field, a tab) keeps it; anywhere else, focus returns to the button.
    ask.close({ refocus: !takesFocus(target) })
  })

  // Escape is heard on the whole page, since the box does not hold focus:
  // after a press on the page beside it, the box is still open and Escape
  // still closes it. Another dialog (a sheet) with focus answers its own.
  useEffect(() => {
    if (leaving) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const focused = document.activeElement
      if (focused instanceof Element && focused.closest('[role="dialog"]:not(.ask-box)')) return
      event.preventDefault()
      ask.close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [leaving, ask])

  return (
    <section
      role="dialog"
      aria-label="Ask Leeway"
      className="ask-box"
      data-state={leaving ? 'closing' : 'open'}
      // While it plays its way out it can be neither reached nor read.
      inert={leaving}
      aria-hidden={leaving || undefined}
      {...outside}
    >
      <ChatThread
        docked
        keptScroll={ask.boxScroll}
        placeholder={askPrompt(ask.screen)}
        untitled={
          <span className="ask-box-title">
            <Logo size={22} />
            Ask Leeway
          </span>
        }
      >
        <button
          type="button"
          className="chat-bar-button"
          aria-label="Close Ask Leeway"
          onClick={() => ask.close()}
        >
          <Icon name="close" size={18} />
        </button>
      </ChatThread>
    </section>
  )
}
