// Which past messages go with a question in Chat, so a follow-up like "and
// next month?" makes sense. A question in a topic goes with that topic's
// latest messages. A quick question goes with the last few of the same
// sitting: asked one after another, with no long break between them. Kept
// small, since every call of the answer sends them again. Pure.

import type { AiMessage } from '../ai/provider.js'
import type { ChatMessage } from '../domain/chat/store.js'
import type { TopicChoice } from '../domain/chat/topics.js'

/** The most of a past conversation sent with a question. */
interface HistoryLimit {
  messages: number
  chars: number
}

export const TOPIC_HISTORY: HistoryLimit = { messages: 20, chars: 16_000 }

/** Three questions with their answers: enough to follow up on, about 2,000 tokens at the very most. */
export const QUICK_HISTORY: HistoryLimit = { messages: 6, chars: 8_000 }

/** A quick question asked this long after the last message starts a new sitting, in milliseconds. */
export const SITTING_BREAK_MS = 30 * 60_000

export function historyLimit(topic: TopicChoice): HistoryLimit {
  return topic === 'quick' ? QUICK_HISTORY : TOPIC_HISTORY
}

/** The messages at the end with no break of SITTING_BREAK_MS between them, or before now. */
function thisSitting(messages: readonly ChatMessage[], now: Date): readonly ChatMessage[] {
  let next = now.getTime()
  let start = messages.length
  while (start > 0) {
    const at = Date.parse(messages[start - 1]!.createdAt)
    if (next - at >= SITTING_BREAK_MS) break
    next = at
    start -= 1
  }
  return messages.slice(start)
}

/** The latest messages that fit in `limit`, starting with a question, since a conversation must. */
function latestThatFit(messages: readonly ChatMessage[], limit: HistoryLimit): ChatMessage[] {
  const kept: ChatMessage[] = []
  let size = 0
  for (const message of messages.slice(-limit.messages).reverse()) {
    size += message.text.length
    if (size > limit.chars) break
    kept.unshift(message)
  }
  while (kept[0]?.role === 'assistant') kept.shift()
  return kept
}

/** The past messages to send with a question asked in `topic` now, from that conversation's own. */
export function historyFor(
  past: readonly ChatMessage[],
  topic: TopicChoice,
  now: Date,
): AiMessage[] {
  const relevant = topic === 'quick' ? thisSitting(past, now) : past
  return latestThatFit(relevant, historyLimit(topic)).map(({ role, text }) =>
    role === 'user' ? { role: 'user', text } : { role: 'assistant', text },
  )
}
