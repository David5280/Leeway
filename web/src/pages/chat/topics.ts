// Where a question in Chat is asked: as a quick question; in a topic it
// starts; or in a topic kept already (server: domain/chat/topics.ts, and
// chat/history.ts for what each is answered with). And which cached read
// shows each.

import type { TopicChoice } from '../../../../server/src/domain/chat/topics'
import type { Output } from '../../api/client'

export type { TopicChoice }
export type ChatTopic = Output<'get_chat'>['topics'][number]

/** get_chat's input: a kept topic's id, or nothing for the quick questions (a new topic has none yet). */
export function chatInput(topic: TopicChoice): { topicId?: string } {
  return typeof topic === 'object' ? { topicId: topic.id } : {}
}

/** One conversation's cached read, as useAction keys it: a topic's, or the quick questions' (null). */
export function chatKey(topicId: string | null): unknown[] {
  return ['action', 'get_chat', topicId ? { topicId } : {}]
}

/** Every conversation's cached read, to refresh them all at once. */
export const EVERY_CHAT = ['action', 'get_chat']

/** What POST /api/chat takes as the topic: none for a quick question. */
export function topicField(topic: TopicChoice): string | undefined {
  if (topic === 'quick') return undefined
  return topic === 'new' ? 'new' : topic.id
}

/** Whether two choices are the same conversation (topics by id). */
export function sameTopic(a: TopicChoice, b: TopicChoice): boolean {
  if (typeof a === 'object' && typeof b === 'object') return a.id === b.id
  return a === b
}
