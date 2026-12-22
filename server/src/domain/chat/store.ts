// What Chat keeps: the words of each question and answer, and the facts the
// owner told it to remember. A message belongs to a topic (topics.ts), or to
// none: then it is a quick question, sent with the next ones only while they
// are asked in the same sitting (chat/history.ts).

import type pg from 'pg'
import { withTransaction } from '../../db/pool.js'
import { AppError, notFound } from '../../errors.js'
import { attachChanges } from './changeStore.js'
import { createTopic, topicTitle, type TopicChoice } from './topics.js'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  createdAt: string
}

/** Something the owner said that still matters later, like a plan or how they are paid. */
export interface CoachFact {
  id: string
  text: string
  createdAt: string
}

/** The most messages shown when Chat opens; older ones stay until the owner starts over. */
export const SHOWN_MESSAGES = 200

/** The most facts kept, so what is sent with every question stays short. */
export const MAX_FACTS = 50

/** The longest fact, in characters: one sentence. */
export const FACT_MAX_LENGTH = 300

type Db = pg.Pool | pg.PoolClient

const MESSAGE_COLUMNS = `id::text, role, text, created_at AS "createdAt"`

/** A topic's latest messages, or the quick questions' (topic null), oldest first. */
export async function listMessages(
  db: Db,
  topicId: string | null = null,
  limit = SHOWN_MESSAGES,
): Promise<ChatMessage[]> {
  const { rows } = await db.query<ChatMessage>(
    `SELECT ${MESSAGE_COLUMNS} FROM (
       SELECT * FROM chat_messages WHERE topic_id IS NOT DISTINCT FROM $1
       ORDER BY id DESC LIMIT $2
     ) latest ORDER BY latest.id`,
    [topicId, limit],
  )
  return rows.map((row) => ({ ...row, createdAt: new Date(row.createdAt).toISOString() }))
}

/** The longest message kept, in characters, as migration 025 allows. */
export const MESSAGE_MAX_LENGTH = 20_000

/** A question with its answer, and where to keep them. */
export interface Keeping {
  question: string
  answer: string
  at: Date
  /** Where it was asked; a quick question when not given. */
  topic?: TopicChoice
  /** The newest message where it was asked, as it was asked; none when not given. */
  latestId?: string | null
  /** The changes offered while answering, tied to the answer as it is kept. */
  offered?: string[]
}

/** A question and its answer, as kept, with the topic they are in (null for a quick question). */
export interface Exchange {
  question: ChatMessage
  answer: ChatMessage
  topicId: string | null
}

/**
 * Keeps a question with its answer, both or neither, so the conversation
 * never holds a question whose answer failed: the owner just asks again.
 * A question that starts a topic starts it here, titled after the question.
 *
 * If the newest message it was asked after is gone, or its topic is, the
 * owner deleted that conversation while it was answered: nothing is kept
 * and null comes back, so a deleted conversation never gets an answer added
 * back to it.
 */
export async function saveExchange(db: pg.Pool, keeping: Keeping): Promise<Exchange | null> {
  const { question, answer, at } = keeping
  return withTransaction(db, async (client) => {
    // Waits for a delete under way, and holds the next one off until this commits.
    await client.query('LOCK TABLE chat_messages IN SHARE ROW EXCLUSIVE MODE')
    if (!(await stillThere(client, keeping))) return null
    const topicId = await keptIn(client, keeping)
    const insert = async (role: ChatMessage['role'], text: string) => {
      const { rows } = await client.query<ChatMessage>(
        `INSERT INTO chat_messages (role, text, created_at, topic_id) VALUES ($1, $2, $3, $4)
         RETURNING ${MESSAGE_COLUMNS}`,
        [role, text, at, topicId],
      )
      return { ...rows[0]!, createdAt: at.toISOString() }
    }
    const kept = {
      question: await insert('user', question),
      answer: await insert('assistant', answer),
    }
    // In the same transaction, so a delete can't take the answer away first.
    await attachChanges(client, keeping.offered ?? [], kept.answer.id)
    return { ...kept, topicId }
  })
}

/** The topic an exchange is kept in: none, the one it starts, or the one it was asked in. */
async function keptIn(db: Db, { topic = 'quick', question, at }: Keeping): Promise<string | null> {
  if (topic === 'quick') return null
  if (topic === 'new') return (await createTopic(db, topicTitle(question), at)).id
  return topic.id
}

/** Whether the conversation a question was asked in is still there to keep it. */
async function stillThere(db: Db, { topic, latestId = null }: Keeping): Promise<boolean> {
  if (typeof topic === 'object' && !(await exists(db, 'chat_topics', topic.id))) return false
  return latestId === null || exists(db, 'chat_messages', latestId)
}

async function exists(db: Db, table: 'chat_topics' | 'chat_messages', id: string) {
  const { rowCount } = await db.query(`SELECT 1 FROM ${table} WHERE id = $1`, [id])
  return rowCount !== 0
}

/** Deletes the quick questions. Topics, and the remembered facts, stay. */
export async function clearMessages(db: Db): Promise<void> {
  await db.query('DELETE FROM chat_messages WHERE topic_id IS NULL')
}

export async function listFacts(db: Db): Promise<CoachFact[]> {
  const { rows } = await db.query<CoachFact>(
    `SELECT id, text, created_at AS "createdAt" FROM coach_facts ORDER BY created_at, id`,
  )
  return rows.map((row) => ({ ...row, createdAt: new Date(row.createdAt).toISOString() }))
}

/**
 * Remembers a fact, or returns the same one already kept (compared without
 * case or extra spaces), so asking twice keeps one.
 */
export async function saveFact(db: Db, text: string, at: Date): Promise<CoachFact> {
  const clean = text.trim().replace(/\s+/g, ' ')
  if (!clean) throw new AppError('invalid_input', 'Say what to remember.')
  if (clean.length > FACT_MAX_LENGTH) {
    throw new AppError('invalid_input', `Keep a fact to ${FACT_MAX_LENGTH} characters.`)
  }
  const facts = await listFacts(db)
  const same = facts.find((fact) => fact.text.toLowerCase() === clean.toLowerCase())
  if (same) return same
  if (facts.length >= MAX_FACTS) {
    throw new AppError(
      'conflict',
      `Leeway already remembers ${MAX_FACTS} things. The owner can delete some in Chat first.`,
    )
  }
  const { rows } = await db.query<CoachFact>(
    `INSERT INTO coach_facts (text, created_at) VALUES ($1, $2)
     RETURNING id, text, created_at AS "createdAt"`,
    [clean, at],
  )
  return { ...rows[0]!, createdAt: at.toISOString() }
}

export async function deleteFact(db: Db, id: string): Promise<void> {
  const { rowCount } = await db.query('DELETE FROM coach_facts WHERE id = $1', [id])
  if (!rowCount) throw notFound('That fact')
}
