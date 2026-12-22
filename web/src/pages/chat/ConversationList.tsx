// Every conversation with Leeway: pinned ones first, then by day, with a
// search over their names and everything said in them.

import { keepPreviousData } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useAction } from '../../api/hooks'
import { SearchField } from '../../components/SearchField'
import { LoadingOrError } from '../../components/ui'
import { useApp } from '../../lib/app'
import { useDebounced } from '../../lib/useDebounced'
import { ConversationRow } from './ConversationRow'
import { byDay, lastUsed, type Clock } from './conversations'

export function ConversationList({
  openId,
  onOpen,
  onDeleted,
}: {
  /** The conversation on screen, marked in the list; null for a new one. */
  openId: string | null
  onOpen: (id: string) => void
  onDeleted: (id: string) => void
}) {
  const { settings } = useApp()
  const [text, setText] = useState('')
  const search = useDebounced(text.trim())
  // The last results stay while the next are read, so the list never blinks as one types.
  const { data, error } = useAction('list_chat_conversations', search ? { search } : {}, {
    placeholderData: keepPreviousData,
  })
  const nav = useRef<HTMLElement>(null)
  if (!data) return <LoadingOrError error={error} />

  const { conversations } = data
  const clock: Clock = { ...settings, now: new Date() }
  return (
    <nav ref={nav} className="conversations" aria-label="Conversations" tabIndex={-1}>
      {(conversations.length > 0 || text !== '') && (
        <SearchField
          label="Search conversations"
          placeholder="Find a conversation"
          value={text}
          onChange={setText}
        />
      )}
      {conversations.length === 0 && (
        <p className="muted" role="status">
          {search ? `Nothing found for "${search}".` : 'Your conversations are kept here.'}
        </p>
      )}
      {byDay(conversations, clock).map((group) => (
        <section key={group.label} aria-label={group.label}>
          <h3 className="conversations-day">{group.label}</h3>
          <ul className="conversations-rows">
            {group.conversations.map((conversation) => (
              <ConversationRow
                key={conversation.id}
                conversation={conversation}
                when={lastUsed(conversation, clock)}
                open={conversation.id === openId}
                onOpen={() => onOpen(conversation.id)}
                onDeleted={() => {
                  // Its row is gone, so focus stays with the list, not the top of the page.
                  nav.current?.focus()
                  onDeleted(conversation.id)
                }}
              />
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}
