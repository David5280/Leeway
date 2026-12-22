// The changes Chat offered, as kept (migration 049): stored when offered,
// tied to the answer once it is kept, and settled once, made or declined.

import type pg from 'pg'
import { AppError, notFound } from '../../errors.js'

type Db = pg.Pool | pg.PoolClient

/** One line of what a change does, like "Budget" and "$400". */
export interface ChangeLine {
  label: string
  value: string
}

export type ChangeStatus = 'offered' | 'made' | 'declined'

/** A change as the owner sees it under the answer that offered it. */
export interface ChatChange {
  id: string
  /** The answer it was offered in. */
  messageId: string
  title: string
  lines: ChangeLine[]
  status: ChangeStatus
}

/** What a change runs: the action and its input, exactly as offered. */
export interface StoredChange {
  action: string
  input: unknown
}

/** Keeps a change offered while a question is answered; its answer is set later. */
export async function insertChange(
  db: Db,
  change: StoredChange & { title: string; lines: ChangeLine[] },
  now: Date,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO chat_changes (action, input, title, lines, created_at)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [change.action, JSON.stringify(change.input), change.title, JSON.stringify(change.lines), now],
  )
  return rows[0]!.id
}

/** Ties the changes offered while answering to the answer that was kept. */
export async function attachChanges(db: Db, ids: string[], messageId: string): Promise<void> {
  if (ids.length === 0) return
  await db.query(`UPDATE chat_changes SET message_id = $2 WHERE id = ANY($1::uuid[])`, [
    ids,
    messageId,
  ])
}

/** Drops changes whose answer was never kept: it failed, or its conversation was deleted. */
export async function dropUnattached(db: Db): Promise<void> {
  await db.query(`DELETE FROM chat_changes WHERE message_id IS NULL`)
}

/** Every change offered in a conversation, oldest first. */
export async function listChanges(db: Db, conversationId: string): Promise<ChatChange[]> {
  const { rows } = await db.query<ChatChange>(
    `SELECT c.id, c.message_id::text AS "messageId", c.title, c.lines, c.status
     FROM chat_changes c JOIN chat_messages m ON m.id = c.message_id
     WHERE m.conversation_id = $1 ORDER BY c.created_at, c.id`,
    [conversationId],
  )
  return rows
}

/**
 * Settles an offered change, once: made or declined. Returns what it runs.
 * A change already settled is refused, so a second tap never runs it twice.
 */
export async function settleChange(
  db: Db,
  id: string,
  status: Exclude<ChangeStatus, 'offered'>,
  now: Date,
): Promise<StoredChange> {
  const { rows } = await db.query<StoredChange & { status: ChangeStatus }>(
    `UPDATE chat_changes SET status = $2, settled_at = $3
     WHERE id = $1 AND message_id IS NOT NULL AND status = 'offered'
     RETURNING action, input`,
    [id, status, now],
  )
  if (rows[0]) return rows[0]
  const { rowCount } = await db.query(
    `SELECT 1 FROM chat_changes WHERE id = $1 AND message_id IS NOT NULL`,
    [id],
  )
  if (!rowCount) throw notFound('Change')
  throw new AppError('conflict', 'This change was already made or turned down.')
}

/** Offers a change again after it failed to run, so the owner can try once more. */
export async function reopenChange(db: Db, id: string): Promise<void> {
  await db.query(`UPDATE chat_changes SET status = 'offered', settled_at = NULL WHERE id = $1`, [
    id,
  ])
}
