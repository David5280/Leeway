// Topic chats: conversations the owner names, pins and comes back to. A
// question asked in a topic is answered with that topic's history; one asked
// outside any topic is a quick question, answered with the last few of the
// same sitting (chat/history.ts).

import type pg from 'pg'
import { withTransaction } from '../../db/pool.js'
import { AppError, notFound } from '../../errors.js'
import { TOPIC_TITLE_MAX } from './limits.js'

/** Where a question is asked: on its own, in a topic it starts, or in a topic kept already. */
export type TopicChoice = 'quick' | 'new' | { id: string }

export interface ChatTopic {
  id: string
  title: string
  pinned: boolean
  createdAt: string
  /** Its newest message's time, or when it was started if it has none. */
  activeAt: string
}

type Db = pg.Pool | pg.PoolClient

const TOPIC_COLUMNS = `t.id, t.title, t.pinned, t.created_at AS "createdAt",
  COALESCE(MAX(m.created_at), t.created_at) AS "activeAt"`

const TOPICS_FROM = `FROM chat_topics t LEFT JOIN chat_messages m ON m.topic_id = t.id`

function asTopic(row: ChatTopic): ChatTopic {
  const iso = (at: string) => new Date(at).toISOString()
  return { ...row, createdAt: iso(row.createdAt), activeAt: iso(row.activeAt) }
}

/** A question as a topic's title: one line, cut at a word to fit. */
export function topicTitle(question: string): string {
  const line = question.trim().replace(/\s+/g, ' ')
  if (line.length <= TOPIC_TITLE_MAX) return line
  const cut = line.slice(0, TOPIC_TITLE_MAX - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`
}

/** A title the owner typed, as kept; refused when empty or too long. */
export function ownTitle(text: string): string {
  const title = text.trim().replace(/\s+/g, ' ')
  if (!title) throw new AppError('invalid_input', 'Give the topic a name.')
  if (title.length > TOPIC_TITLE_MAX) {
    throw new AppError('invalid_input', `Keep a topic's name to ${TOPIC_TITLE_MAX} characters.`)
  }
  return title
}

/** Every topic: pinned ones first, then the most recently used. */
export async function listTopics(db: Db): Promise<ChatTopic[]> {
  const { rows } = await db.query<ChatTopic>(
    `SELECT ${TOPIC_COLUMNS} ${TOPICS_FROM}
     GROUP BY t.id ORDER BY t.pinned DESC, "activeAt" DESC, t.id`,
  )
  return rows.map(asTopic)
}

/** One topic; not found when it was deleted. */
export async function getTopic(db: Db, id: string): Promise<ChatTopic> {
  const { rows } = await db.query<ChatTopic>(
    `SELECT ${TOPIC_COLUMNS} ${TOPICS_FROM} WHERE t.id = $1 GROUP BY t.id`,
    [id],
  )
  if (!rows[0]) throw notFound('That topic')
  return asTopic(rows[0])
}

/** Starts a topic; its title is already clean (topicTitle or ownTitle). */
export async function createTopic(db: Db, title: string, at: Date): Promise<ChatTopic> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO chat_topics (title, created_at) VALUES ($1, $2) RETURNING id`,
    [title, at],
  )
  const when = at.toISOString()
  return { id: rows[0]!.id, title, pinned: false, createdAt: when, activeAt: when }
}

/** Renames a topic, pins it or unpins it. */
export async function updateTopic(
  db: Db,
  id: string,
  change: { title?: string; pinned?: boolean },
): Promise<ChatTopic> {
  const title = change.title === undefined ? null : ownTitle(change.title)
  const { rowCount } = await db.query(
    `UPDATE chat_topics SET title = COALESCE($2, title), pinned = COALESCE($3, pinned)
     WHERE id = $1`,
    [id, title, change.pinned ?? null],
  )
  if (!rowCount) throw notFound('That topic')
  return getTopic(db, id)
}

/** Deletes a topic with its messages; an answer still on its way to it is not kept. */
export async function deleteTopic(db: pg.Pool, id: string): Promise<void> {
  await withTransaction(db, async (client) => {
    // Taken before the topic's row, as saveExchange takes it, so the two never wait on each other.
    await client.query('LOCK TABLE chat_messages IN SHARE ROW EXCLUSIVE MODE')
    const { rowCount } = await client.query('DELETE FROM chat_topics WHERE id = $1', [id])
    if (!rowCount) throw notFound('That topic')
  })
}

/**
 * Turns a quick question's answer, with its question, into a topic titled
 * after the question, so the owner can keep talking about it.
 */
export async function followUp(db: pg.Pool, answerId: string, at: Date): Promise<ChatTopic> {
  return withTransaction(db, async (client) => {
    // The same lock saveExchange takes, so a start-over can't land halfway through.
    await client.query('LOCK TABLE chat_messages IN SHARE ROW EXCLUSIVE MODE')
    const { rows } = await client.query<{ id: string; text: string }>(
      `SELECT q.id::text, q.text FROM chat_messages a
       JOIN LATERAL (
         SELECT id, text FROM chat_messages
         WHERE topic_id IS NULL AND role = 'user' AND id < a.id
         ORDER BY id DESC LIMIT 1
       ) q ON true
       WHERE a.id = $1 AND a.role = 'assistant' AND a.topic_id IS NULL`,
      [answerId],
    )
    const question = rows[0]
    if (!question) throw notFound('That answer')
    const topic = await createTopic(client, topicTitle(question.text), at)
    await client.query('UPDATE chat_messages SET topic_id = $1 WHERE id IN ($2, $3)', [
      topic.id,
      question.id,
      answerId,
    ])
    // Its messages carry their own times, so it is read back for when it was last used.
    return getTopic(client, topic.id)
  })
}
