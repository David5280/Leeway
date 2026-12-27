// Asking Chat a question: the question and answer while it streams, then
// the kept exchange added to its conversation, or to the one it started.

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { askChat, type ChatEvent, type ScreenContext } from '../../api/chat'
import { ApiError, type Output } from '../../api/client'
import { chatKey, EVERY_CHAT } from './conversations'

type ChatView = Output<'get_chat'>
type Kept = Extract<ChatEvent, { type: 'done' }>

/** The question being answered, with what has streamed so far. */
export interface Pending {
  question: string
  /** The conversation it was asked in, so it shows only there; null while it starts one. */
  conversationId: string | null
  text: string
  /** The tool running now, by its title, like "Money check-in". */
  tool: string | null
}

/** Why a question went unanswered; a limit is a pause, not a problem. */
export interface Unanswered {
  message: string
  limit: boolean
}

export interface Asking {
  pending: Pending | null
  error: Unanswered | null
  /** The answer that last finished here, for screen readers to announce. */
  finished: string | null
  /** Sends a question in a conversation, or to start one, with the screen it was asked from if known. */
  ask: (question: string, conversationId: string | null, context?: ScreenContext) => void
}

/** What the conversation on screen does as a question asked in it, or starting one, settles. */
export interface Outcomes {
  /** It failed and is handed back, so it can be sent again without typing it twice. */
  onFailed: (question: string, conversationId: string | null) => void
  /** Another question is still being answered, so this one is handed back to wait. */
  onBusy: (question: string, conversationId: string | null) => void
  /** It started this conversation. */
  onStarted: (conversationId: string) => void
}

/**
 * Sends questions one at a time.
 *
 * Leaving the page stops reading the answer, but the server still finishes
 * and keeps it. A question asked while that one is still being answered is
 * refused as a conflict, which is no problem: it is handed back, and
 * get_chat is read again, which says an answer is under way (useConversation
 * waits for it).
 */
export function useAsk({ onFailed, onBusy, onStarted }: Outcomes): Asking {
  const client = useQueryClient()
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState<Unanswered | null>(null)
  const [finished, setFinished] = useState<string | null>(null)
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  const refresh = () => {
    for (const queryKey of EVERY_CHAT) void client.invalidateQueries({ queryKey })
  }

  /** Adds a kept exchange to its conversation's read, or makes that read for one it started. */
  const keep = (askedIn: string | null, event: Kept) => {
    const { question, answer, conversation } = event
    // One just started has no read of its own yet, so it borrows what every read shares.
    const before = client.getQueryData<ChatView>(chatKey(askedIn ? { id: askedIn } : 'new'))
    if (!before) return
    const messages = askedIn ? [...before.messages, question, answer] : [question, answer]
    client.setQueryData<ChatView>(chatKey({ id: conversation.id }), {
      ...before,
      conversation,
      messages,
      changes: askedIn ? before.changes : [],
      answering: false,
    })
  }

  const fail = (question: string, askedIn: string | null, message: string, limit = false) => {
    setPending(null)
    setError({ message, limit })
    onFailed(question, askedIn)
  }

  const refused = (question: string, askedIn: string | null, failure: unknown) => {
    const code = failure instanceof ApiError ? failure.code : null
    if (code === 'conflict') {
      setPending(null)
      onBusy(question, askedIn)
      refresh()
      return
    }
    fail(question, askedIn, (failure as Error).message, code === 'ai_limit')
    // Its conversation was deleted elsewhere: read again, so it closes.
    if (code === 'not_found') refresh()
  }

  const handle = (question: string, askedIn: string | null, event: ChatEvent) => {
    if (event.type === 'text') {
      setPending((now) => now && { ...now, text: now.text + event.text, tool: null })
    } else if (event.type === 'so_far') {
      setPending((now) => now && { ...now, text: event.text })
    } else if (event.type === 'tool') {
      setPending((now) => now && { ...now, tool: event.title })
    } else if (event.type === 'error') {
      fail(question, askedIn, event.message, event.limit === true)
    } else if (event.type === 'cleared') {
      // Its conversation was deleted while this was answered: nothing was kept.
      setPending(null)
      refresh()
    } else {
      keep(askedIn, event)
      if (askedIn === null) onStarted(event.conversation.id)
      setPending(null)
      setFinished(event.answer.text)
      // The day's allowance and the list moved; the facts may have too.
      refresh()
    }
  }

  const ask = (text: string, conversationId: string | null, context?: ScreenContext) => {
    const question = text.trim()
    if (!question || pending) return
    const controller = new AbortController()
    stop.current = controller
    setError(null)
    setFinished(null)
    setPending({ question, conversationId, text: '', tool: null })
    const onEvent = (event: ChatEvent) => handle(question, conversationId, event)
    const where = { context, conversationId: conversationId ?? undefined }
    askChat(question, onEvent, controller.signal, where).catch((failure: unknown) =>
      refused(question, conversationId, failure),
    )
  }

  return { pending, error, finished, ask }
}
