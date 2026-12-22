// Chat's conversations: every question belongs to one. A conversation starts
// with its first question and is named after it, so the owner never has to
// save or sort anything; they can rename, pin or delete one. It goes on until
// nothing was asked for CONVERSATION_BREAK_MS, and any one can be opened again
// and carried on, answered with its own history (chat/history.ts).

import type pg from 'pg'
import { withTransaction } from '../../db/pool.js'
import { AppError, notFound } from '../../errors.js'
import { containing } from '../../lib/likePattern.js'
import { CONVERSATION_BREAK_MS, CONVERSATION_TITLE_MAX } from './limits.js'

export interface Conversation {
  id: string
  title: string
  pinned: boolean
  createdAt: string
  /** Its newest message's time. */
  activeAt: string
}

type Db = pg.Pool | pg.PoolClient

/**
 * Reads conversations. When one was last used is its newest message's time,
 * worked out here and kept nowhere else.
 */
async function read(db: Db, rest: string, params: unknown[] = []): Promise<Conversation[]> {
  const { rows } = await db.query<Conversation>(
    `SELECT * FROM (
       SELECT c.id, c.title, c.pinned, c.created_at AS "createdAt",
         COALESCE(
           (SELECT max(m.created_at) FROM chat_messages m WHERE m.conversation_id = c.id),
           c.created_at
         ) AS "activeAt"
       FROM chat_conversations c
     ) conversation ${rest}`,
    params,
  )
  const iso = (at: string) => new Date(at).toISOString()
  return rows.map((row) => ({
    ...row,
    createdAt: iso(row.createdAt),
    activeAt: iso(row.activeAt),
  }))
}

/** A question as its conversation's title: one line, cut at a word to fit. */
export function conversationTitle(question: string): string {
  const line = question.trim().replace(/\s+/g, ' ')
  if (line.length <= CONVERSATION_TITLE_MAX) return line
  const cut = line.slice(0, CONVERSATION_TITLE_MAX - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`
}

/** A title the owner typed, as kept; refused when empty or too long. */
export function ownTitle(text: string): string {
  const title = text.trim().replace(/\s+/g, ' ')
  if (!title) throw new AppError('invalid_input', 'Give the conversation a name.')
  if (title.length > CONVERSATION_TITLE_MAX) {
    throw new AppError(
      'invalid_input',
      `Keep a conversation's name to ${CONVERSATION_TITLE_MAX} characters.`,
    )
  }
  return title
}

/**
 * Every conversation, or those with `search` in their name or in anything
 * said: pinned ones first, then the most recently used.
 */
export async function listConversations(db: Db, search?: string): Promise<Conversation[]> {
  const order = `ORDER BY pinned DESC, "activeAt" DESC, id`
  const wanted = search?.trim()
  if (!wanted) return read(db, order)
  return read(
    db,
    `WHERE title ILIKE $1 OR EXISTS (
       SELECT 1 FROM chat_messages m WHERE m.conversation_id = conversation.id AND m.text ILIKE $1
     ) ${order}`,
    [containing(wanted)],
  )
}

/** One conversation; not found when it was deleted. */
export async function getConversation(db: Db, id: string): Promise<Conversation> {
  const [found] = await read(db, 'WHERE id = $1', [id])
  if (!found) throw notFound('That conversation')
  return found
}

/** The conversation still going on now, or null once it has been quiet for CONVERSATION_BREAK_MS. */
export async function currentConversation(db: Db, now: Date): Promise<Conversation | null> {
  const [latest] = await read(db, 'ORDER BY "activeAt" DESC, id LIMIT 1')
  if (!latest) return null
  const quiet = now.getTime() - Date.parse(latest.activeAt)
  return quiet < CONVERSATION_BREAK_MS ? latest : null
}

/** Starts a conversation named after its first question; returns its id. */
export async function startConversation(db: Db, question: string, at: Date): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO chat_conversations (title, created_at) VALUES ($1, $2) RETURNING id`,
    [conversationTitle(question), at],
  )
  return rows[0]!.id
}

/** Renames a conversation, pins it or unpins it. */
export async function updateConversation(
  db: Db,
  id: string,
  change: { title?: string; pinned?: boolean },
): Promise<Conversation> {
  const title = change.title === undefined ? null : ownTitle(change.title)
  const { rowCount } = await db.query(
    `UPDATE chat_conversations SET title = COALESCE($2, title), pinned = COALESCE($3, pinned)
     WHERE id = $1`,
    [id, title, change.pinned ?? null],
  )
  if (!rowCount) throw notFound('That conversation')
  return getConversation(db, id)
}

/** Deletes a conversation with its messages; an answer still on its way to it is not kept. */
export async function deleteConversation(db: pg.Pool, id: string): Promise<void> {
  await withTransaction(db, async (client) => {
    // Taken before the conversation's row, as saveExchange takes it, so the two never wait on each other.
    await client.query('LOCK TABLE chat_messages IN SHARE ROW EXCLUSIVE MODE')
    const { rowCount } = await client.query('DELETE FROM chat_conversations WHERE id = $1', [id])
    if (!rowCount) throw notFound('That conversation')
  })
}
