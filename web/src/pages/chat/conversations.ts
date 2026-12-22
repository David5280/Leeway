// Which of Ask Leeway's conversations is open, the cached read that shows
// it, and the list of them sorted by day (server: domain/chat/conversations.ts).

import type { Output } from '../../api/client'
import { dateParts, daysBetween, todayIn } from '../../lib/dates'
import { longDate, shortDate } from '../../lib/format'

export type Conversation = Output<'list_chat_conversations'>['conversations'][number]

/**
 * The conversation open: the one still going on, which only the server
 * knows ("current", until it says which); a new one, which starts with its
 * first question; or one kept already.
 */
export type OpenConversation = 'current' | 'new' | { id: string }

/** get_chat's input: a kept conversation's id, or nothing for the one going on. */
export function chatInput(open: OpenConversation): { conversationId?: string } {
  return typeof open === 'object' ? { conversationId: open.id } : {}
}

/** The cached read of an open conversation, as useAction keys it. */
export function chatKey(open: OpenConversation): unknown[] {
  return ['action', 'get_chat', chatInput(open)]
}

/** Every cached read of a conversation and of the list, to refresh them all at once. */
export const EVERY_CHAT = [
  ['action', 'get_chat'],
  ['action', 'list_chat_conversations'],
]

/** The owner's clock and way of writing dates, and the time now. */
export interface Clock {
  timeZone: string
  locale: string
  now: Date
}

/** Conversations under one heading, like "Yesterday". */
export interface Group {
  label: string
  conversations: Conversation[]
}

/** How many days ago it was last used, on the owner's calendar. */
function daysAgo({ activeAt }: Conversation, { timeZone, now }: Clock): number {
  return daysBetween(todayIn(timeZone, new Date(activeAt)), todayIn(timeZone, now))
}

/** The heading a conversation goes under: "Today", "This week", then its month. */
function heading(conversation: Conversation, clock: Clock): string {
  if (conversation.pinned) return 'Pinned'
  const days = daysAgo(conversation, clock)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return 'This week'
  const { timeZone, locale, now } = clock
  const day = todayIn(timeZone, new Date(conversation.activeAt))
  const thisYear = dateParts(day).year === dateParts(todayIn(timeZone, now)).year
  return new Date(conversation.activeAt).toLocaleDateString(locale, {
    month: 'long',
    ...(thisYear ? {} : { year: 'numeric' }),
    timeZone,
  })
}

/** The list under its headings, keeping the server's order: pinned first, then the latest. */
export function byDay(conversations: readonly Conversation[], clock: Clock): Group[] {
  const groups: Group[] = []
  for (const conversation of conversations) {
    const label = heading(conversation, clock)
    const last = groups.at(-1)
    if (last?.label === label) last.conversations.push(conversation)
    else groups.push({ label, conversations: [conversation] })
  }
  return groups
}

/** When it was last used, as short as is clear: "11:42 AM", "Mon", "Nov 14" or "Nov 14, 2025". */
export function lastUsed(conversation: Conversation, clock: Clock): string {
  const { timeZone, locale, now } = clock
  const days = daysAgo(conversation, clock)
  const at = new Date(conversation.activeAt)
  if (days <= 1 && !(conversation.pinned && days === 1)) {
    return at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone })
  }
  if (days < 7) return at.toLocaleDateString(locale, { weekday: 'short', timeZone })
  const day = todayIn(timeZone, at)
  const thisYear = dateParts(day).year === dateParts(todayIn(timeZone, now)).year
  return thisYear ? shortDate(day, locale) : longDate(day, locale)
}
