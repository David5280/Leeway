// Reading the open conversation. Which one is still going on is the
// server's to say, asked once ("current"); from then on it is open by name,
// so it never closes under someone reading it when its time is up.

import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { ApiError, type Output } from '../../api/client'
import { useAction } from '../../api/hooks'
import type { AskTalk } from '../../components/ask/AskProvider'
import { chatInput, chatKey, type Conversation } from './conversations'

/** How often to look for an answer the server is still writing, in milliseconds. */
const ANSWER_POLL_MS = 1500

/**
 * How long the conversation read counts as fresh, in milliseconds. The box
 * is drawn anew each time it opens and on every tab, and this keeps those
 * from reading it again. A question asked here refreshes it at once
 * (useAsk.ts), so this only delays seeing one asked on another device.
 */
export const CONVERSATION_FRESH_MS = 5 * 60_000

export interface OpenChat {
  /** The read behind it, for what every conversation shares; undefined until it lands. */
  data: Output<'get_chat'> | undefined
  error: Error | null
  /** The conversation on screen; null for a new one. */
  conversation: Conversation | null
  messages: Output<'get_chat'>['messages']
  /** The question streaming here, if it was asked in this conversation. */
  pending: AskTalk['pending']
}

/**
 * The open conversation, read again every ANSWER_POLL_MS while the server is
 * still answering a question this page is not streaming, until it lands. One
 * deleted elsewhere closes, for a new one.
 */
export function useConversation({ open, settle, pending }: AskTalk): OpenChat {
  const client = useQueryClient()
  const { data, error, isFetching } = useAction('get_chat', chatInput(open), {
    staleTime: CONVERSATION_FRESH_MS,
    refetchInterval: (query) => (query.state.data?.answering ? ANSWER_POLL_MS : false),
  })

  const gone = error instanceof ApiError && error.code === 'not_found'
  useEffect(() => {
    if (gone) settle('new')
  }, [gone, settle])

  // Once the server says which one is going on, it is open by name. An answer
  // still on its way may be starting one, so that is waited for first, and so
  // is a read under way, since what was read before may be over by now.
  useEffect(() => {
    if (open !== 'current' || !data || isFetching || data.answering) return
    if (!data.conversation) return settle('new')
    const named = { id: data.conversation.id }
    client.setQueryData(chatKey(named), data)
    settle(named, Date.parse(data.conversation.activeAt))
  }, [open, data, isFetching, settle, client])

  // A new conversation borrows the read of the one going on, for what they share.
  const conversation = open === 'new' ? null : (data?.conversation ?? null)
  const here = pending && pending.conversationId === (conversation?.id ?? null)
  return {
    data,
    error,
    conversation,
    messages: conversation ? data!.messages : [],
    pending: here ? pending : null,
  }
}
