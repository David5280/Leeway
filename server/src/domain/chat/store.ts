// What Chat keeps: the words of each question and answer, and the facts the
// owner told it to remember. Every message belongs to a conversation
// (conversations.ts).

import type pg from 'pg'
import { withTransaction } from '../../db/pool.js'
import { AppError, notFound } from '../../errors.js'
import { attachChanges } from './changeStore.js'
import { getConversation, startConversation, type Conversation } from './conversations.js'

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

/** The most messages of a conversation shown; older ones are kept. */
export const SHOWN_MESSAGES = 200

/** The most facts kept, so what is sent with every question stays short. */
export const MAX_FACTS = 50

/** The longest fact, in characters: one sentence. */
export const FACT_MAX_LENGTH = 300

type Db = pg.Pool | pg.PoolClient

const MESSAGE_COLUMNS = `id::text, role, text, created_at AS "createdAt"`

/** A conversation's latest messages, oldest first. */
export async function listMessages(
  db: Db,
  conversationId: string,
  limit = SHOWN_MESSAGES,
): Promise<ChatMessage[]> {
  const { rows } = await db.query<ChatMessage>(
    `SELECT ${MESSAGE_COLUMNS} FROM (
       SELECT * FROM chat_messages WHERE conversation_id = $1
       ORDER BY id DESC LIMIT $2
     ) latest ORDER BY latest.id`,
    [conversationId, limit],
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
  /** The conversation it was asked in; null when the question starts one. */
  conversationId: string | null
  /** The changes offered while answering, tied to the answer as it is kept. */
  offered?: string[]
}

/** A question and its answer, as kept, with the conversation they are in. */
export interface Exchange {
  question: ChatMessage
  answer: ChatMessage
  conversation: Conversation
}

/**
 * Keeps a question with its answer, both or neither, so a conversation never
 * holds a question whose answer failed: the owner just asks again. A question
 * that starts a conversation starts it here, so none is ever empty.
 *
 * If the owner deleted the conversation while the question was answered,
 * nothing is kept and null comes back, so it never comes back to life.
 */
export async function saveExchange(db: pg.Pool, keeping: Keeping): Promise<Exchange | null> {
  const { question, answer, at, offered = [] } = keeping
  return withTransaction(db, async (client) => {
    // Waits for a delete under way, and holds the next one off until this commits.
    await client.query('LOCK TABLE chat_messages IN SHARE ROW EXCLUSIVE MODE')
    const conversationId = await keptIn(client, keeping)
    if (conversationId === null) return null
    const insert = async (role: ChatMessage['role'], text: string) => {
      const { rows } = await client.query<ChatMessage>(
        `INSERT INTO chat_messages (role, text, created_at, conversation_id)
         VALUES ($1, $2, $3, $4) RETURNING ${MESSAGE_COLUMNS}`,
        [role, text, at, conversationId],
      )
      return { ...rows[0]!, createdAt: at.toISOString() }
    }
    const kept = {
      question: await insert('user', question),
      answer: await insert('assistant', answer),
    }
    // In the same transaction, so a delete can't take the answer away first.
    await attachChanges(client, offered, kept.answer.id)
    return { ...kept, conversation: await getConversation(client, conversationId) }
  })
}

/** The conversation to keep an exchange in, started if need be; null when it was deleted. */
async function keptIn(db: Db, { conversationId, question, at }: Keeping): Promise<string | null> {
  if (conversationId === null) return startConversation(db, question, at)
  const { rowCount } = await db.query('SELECT 1 FROM chat_conversations WHERE id = $1', [
    conversationId,
  ])
  return rowCount ? conversationId : null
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
