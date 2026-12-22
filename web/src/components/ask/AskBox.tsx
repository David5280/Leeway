// Ask Leeway's box: the conversation in a good-sized box anchored to the
// corner its button sits in (AskFab.tsx). Its header names the conversation,
// leads to past ones and closes the box; the conversation scrolls above the
// question field.
//
// It is not modal: the page under it stays in view and usable, with no dim
// layer and no scroll lock. A press outside it, Escape or its close button
// shrinks it back into the button (so does following a link in an answer,
// pages/chat/AnswerText.tsx). Closing never stops an answer on its way.

import { useEffect } from 'react'
import { ChatThread } from '../../pages/chat/ChatThread'
import { Icon, Logo } from '../ui'
import type { AskControls } from './AskProvider'
import { takesFocus, useOutsidePress } from './useOutsidePress'

/** What the empty field says, naming the screen: "Ask about Plan". */
export function askPrompt(screen: string): string {
  return `Ask about ${screen}`
}

export function AskBox({ ask, leaving }: { ask: AskControls; leaving: boolean }) {
  // A press on something that takes focus (a field, a tab) keeps it; anywhere else, focus returns to the button.
  const outside = useOutsidePress(!leaving, (target) => ask.close({ refocus: !takesFocus(target) }))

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
