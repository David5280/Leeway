// The bar over a conversation: its name, a clock that swaps it for the list
// of past ones and back, and a plus that starts a new one. In Ask Leeway's
// box it is the box's own header, with its close button at the end.

import type { ReactNode, Ref } from 'react'
import { Icon } from '../../components/ui'

export function ChatBar({
  title,
  list,
  listButton,
  onNew,
  children,
}: {
  title: ReactNode
  /** The list's button; left out where the list is always in view. */
  list?: { shown: boolean; toggle: () => void }
  /** The list's button itself, so focus can come back to it. */
  listButton?: Ref<HTMLButtonElement>
  onNew: () => void
  /** Drawn at the end, like the box's close button. */
  children?: ReactNode
}) {
  return (
    <header className="chat-bar">
      {list && (
        <button
          ref={listButton}
          type="button"
          className="chat-bar-button"
          aria-label={list.shown ? 'Back to the conversation' : 'Past conversations'}
          onClick={list.toggle}
        >
          <Icon name={list.shown ? 'back' : 'clock'} size={20} />
        </button>
      )}
      <h2 className="chat-bar-title">{list?.shown ? 'Conversations' : title}</h2>
      <button
        type="button"
        className="chat-bar-button"
        aria-label="New conversation"
        onClick={onNew}
      >
        <Icon name="plus" size={20} />
      </button>
      {children}
    </header>
  )
}
