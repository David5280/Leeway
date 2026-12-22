// Ask Leeway wherever it is shown: the full Chat page, or its box in the
// corner of any screen. Its state lives in AskProvider, so both show the same
// conversation and a question keeps streaming while the box is closed or the
// owner moves between screens.
//
// A bar names the conversation and leads to the past ones and to a new one.
// The list takes the conversation's place, except on a computer's full page,
// where there is room to keep it open beside it.

import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { useAskTalk } from '../../components/ask/AskProvider'
import { useFrame } from '../../components/shell/frame'
import { ChatBar } from './ChatBar'
import { ConversationList } from './ConversationList'
import { Talk } from './Talk'
import { useConversation } from './useConversation'

export function ChatThread({
  untitled,
  placeholder,
  docked = false,
  keptScroll,
  children,
}: {
  /** What the bar says while a new conversation has no name yet. */
  untitled: ReactNode
  /** What the empty field says, like "Ask about Payday". */
  placeholder?: string
  /** Laid out for Ask Leeway's box: the conversation scrolls, the field stays at the bottom. */
  docked?: boolean
  /** Where the docked conversation's scroll is kept between drawings (AskProvider). */
  keptScroll?: RefObject<number | null>
  /** Drawn at the end of the bar, like the box's close button. */
  children?: ReactNode
}) {
  const talk = useAskTalk()
  const { goTo, askToType, wantsFocus, visit } = talk
  const chat = useConversation(talk)
  const beside = useFrame() === 'sidebar' && !docked
  const [listing, setListing] = useState(false)
  const listButton = useRef<HTMLButtonElement>(null)
  // Asked to type (the "/" key, or a card held) with the list open: back to the field.
  if (wantsFocus && listing) setListing(false)

  const openId = chat.conversation?.id ?? null
  const list = (
    <ConversationList
      openId={openId}
      onOpen={(id) => {
        setListing(false)
        goTo({ id })
        listButton.current?.focus()
      }}
      onDeleted={(id) => {
        if (id === openId) goTo('new')
      }}
    />
  )
  const shown = listing && !beside
  const bar = (
    <ChatBar
      // Nothing until it is read, rather than "New" for a moment over an old one.
      title={chat.data && (chat.conversation?.title ?? untitled)}
      list={beside ? undefined : { shown, toggle: () => setListing((was) => !was) }}
      listButton={listButton}
      onNew={() => {
        goTo('new')
        askToType()
      }}
    >
      {children}
    </ChatBar>
  )
  const conversation = (
    // Drawn afresh for each one opened, so it opens at its end.
    <Talk
      key={visit}
      chat={chat}
      placeholder={placeholder}
      docked={docked}
      keptScroll={keptScroll}
    />
  )

  if (beside) {
    return (
      <div className="chat-columns">
        <aside className="card chat-aside">{list}</aside>
        <div className="chat">
          {bar}
          {conversation}
        </div>
      </div>
    )
  }
  return (
    <div className={docked ? 'chat chat-docked' : 'chat'}>
      {bar}
      {shown ? <div className="chat-scroll">{list}</div> : conversation}
    </div>
  )
}
