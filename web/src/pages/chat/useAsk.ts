// Asking Chat a question: the question and answer while it streams, then
// the kept exchange added to its conversation (a topic's, or the quick
// questions').

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { askChat, type ChatEvent, type ScreenContext } from '../../api/chat'
import { ApiError, type Output } from '../../api/client'
import { chatKey, EVERY_CHAT, topicField, type TopicChoice } from './topics'

type ChatView = Output<'get_chat'>

/** The question being answered, with what has streamed so far. */
export interface Pending {
  question: string
  /** Where it was asked, so it shows only there. */
  topic: TopicChoice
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
  /** Sends a question, with the screen (and card) it was asked from when known, in a topic or quick. */
  ask: (question: string, context?: ScreenContext, topic?: TopicChoice) => void
}

/**
 * Sends questions one at a time. A failed question is handed back through
 * onFailed, with the conversation it was asked in, so the owner can send it
 * again there without typing it twice.
 *
 * Leaving the page stops reading the answer, but the server still finishes
 * and keeps it. A question asked while that one is still being answered is
 * refused as a conflict, which is no problem: it is handed back, and
 * get_chat is read again, which says an answer is under way (Chat.tsx waits
 * for it).
 *
 * A question that starts a topic hands the new topic's id to onStarted once
 * it is kept, so the owner stays in that conversation.
 */
export function useAsk(
  onFailed: (question: string, topic: TopicChoice) => void,
  onStarted: (topicId: string) => void,
): Asking {
  const client = useQueryClient()
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState<Unanswered | null>(null)
  const [finished, setFinished] = useState<string | null>(null)
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  const refresh = () => void client.invalidateQueries({ queryKey: EVERY_CHAT })

  const fail = (question: string, topic: TopicChoice, message: string, limit = false) => {
    setPending(null)
    setError({ message, limit })
    onFailed(question, topic)
  }

  const refused = (question: string, topic: TopicChoice, failure: unknown) => {
    const code = failure instanceof ApiError ? failure.code : null
    if (code === 'conflict') {
      setPending(null)
      onFailed(question, topic)
      refresh()
      return
    }
    fail(question, topic, (failure as Error).message, code === 'ai_limit')
    // A topic deleted elsewhere: read again, so its conversation closes.
    if (code === 'not_found') refresh()
  }

  const handle = (question: string, topic: TopicChoice, event: ChatEvent) => {
    if (event.type === 'text') {
      setPending((now) => now && { ...now, text: now.text + event.text, tool: null })
    } else if (event.type === 'tool') {
      setPending((now) => now && { ...now, tool: event.title })
    } else if (event.type === 'error') {
      fail(question, topic, event.message, event.limit === true)
    } else if (event.type === 'cleared') {
      // Its conversation was deleted while this was answered: nothing was kept.
      setPending(null)
      refresh()
    } else {
      client.setQueryData<ChatView>(chatKey(event.topicId), (chat) =>
        chat ? { ...chat, messages: [...chat.messages, event.question, event.answer] } : chat,
      )
      if (topic === 'new' && event.topicId) onStarted(event.topicId)
      setPending(null)
      setFinished(event.answer.text)
      // The day's allowance moved; the facts and topics may have too.
      refresh()
    }
  }

  const ask = (text: string, context?: ScreenContext, topic: TopicChoice = 'quick') => {
    const question = text.trim()
    if (!question || pending) return
    const controller = new AbortController()
    stop.current = controller
    setError(null)
    setFinished(null)
    setPending({ question, topic, text: '', tool: null })
    const onEvent = (event: ChatEvent) => handle(question, topic, event)
    const where = { context, topic: topicField(topic) }
    askChat(question, onEvent, controller.signal, where).catch((failure: unknown) =>
      refused(question, topic, failure),
    )
  }

  return { pending, error, finished, ask }
}
