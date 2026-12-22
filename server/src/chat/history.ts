// Which past messages go with a question in Chat, so a follow-up like "and
// next month?" makes sense: the latest of its own conversation, however old,
// and none of any other. Kept small, since every call of the answer sends
// them again. Pure.

import type { AiMessage } from '../ai/provider.js'
import type { ChatMessage } from '../domain/chat/store.js'

/** The most past messages sent with a question: ten questions with their answers. */
export const HISTORY_MESSAGES = 20

/** The most characters of them, about 4,000 tokens. Ten usual questions and answers are about half that. */
export const HISTORY_MAX_CHARS = 16_000

/** The latest messages that fit, starting with a question, since a conversation must. */
export function historyFor(past: readonly ChatMessage[]): AiMessage[] {
  const kept: ChatMessage[] = []
  let size = 0
  for (const message of past.slice(-HISTORY_MESSAGES).reverse()) {
    size += message.text.length
    if (size > HISTORY_MAX_CHARS) break
    kept.unshift(message)
  }
  while (kept[0]?.role === 'assistant') kept.shift()
  return kept.map(({ role, text }) =>
    role === 'user' ? { role: 'user', text } : { role: 'assistant', text },
  )
}
