// Tags: the owner's own labels on transactions, like "vacation" or "wedding",
// that cut across categories (migrations/051_transaction_tags.sql). A tag
// lives only on the transactions it labels, so the tags in use, and what each
// came to, are always read from them: there is no second list to keep in step.

import { z } from 'zod'
import type { Db } from '../db/pool.js'
import { AppError } from '../errors.js'
import { addDays } from '../lib/dates.js'
import { isoDateSchema, tagSchema } from '../lib/schemas.js'
import { rangeParams, WHOLE_IN_RANGES_SQL } from './categoryTotals.js'
import { countedSql } from './counted.js'
import { getTransaction, type Transaction } from './transactions.js'

/** At most this many tags on one transaction: labels, not a description. */
export const MAX_TAGS = 10

/** Some tags, each once, in the order given. */
const tagListSchema = z
  .array(tagSchema)
  .max(MAX_TAGS)
  .transform((tags) => [...new Set(tags)])

/**
 * Tags to put on one transaction and tags to take off it. A change names
 * only what moves, never the whole list, so a caller that cannot read every
 * tag (Chat, whose view of names is softened) never drops one by accident.
 */
export const tagChangeSchema = z.object({
  id: z.uuid(),
  addTags: tagListSchema.default([]),
  removeTags: tagListSchema.default([]),
})

/** Adds and removes a transaction's tags, keeping the ones left in their order. */
export async function changeTags(
  db: Db,
  { id, addTags, removeTags }: z.infer<typeof tagChangeSchema>,
): Promise<Transaction> {
  // Locked, so two changes at once both land rather than one undoing the other.
  const { rows } = await db.query<{ tags: string[] }>(
    'SELECT tags FROM transactions WHERE id = $1 FOR UPDATE',
    [id],
  )
  // Read through getTransaction for its not found when the id is unknown.
  if (!rows[0]) return getTransaction(db, id)
  const kept = rows[0].tags.filter((tag) => !removeTags.includes(tag))
  const tags = [...kept, ...addTags.filter((tag) => !kept.includes(tag))]
  if (tags.length > MAX_TAGS) {
    throw new AppError('invalid_input', `A transaction can have at most ${MAX_TAGS} tags`)
  }
  await db.query('UPDATE transactions SET tags = $2, updated_at = now() WHERE id = $1', [id, tags])
  return getTransaction(db, id)
}

/**
 * Every tag on any transaction, the most used first: what the tag filter
 * offers and the tag box suggests. Unlike tagTotals it counts transactions
 * left out of totals too, since Activity lists those as well.
 */
export async function tagsInUse(db: Db): Promise<string[]> {
  const { rows } = await db.query<{ tag: string }>(
    `SELECT tag FROM transactions t CROSS JOIN LATERAL unnest(t.tags) AS tag
     GROUP BY tag ORDER BY count(*) DESC, tag`,
  )
  return rows.map((row) => row.tag)
}

export const tagTotalsInputSchema = z.object({
  start: isoDateSchema.optional(),
  /** Inclusive. */
  end: isoDateSchema.optional(),
})

/** What one tag's transactions came to. */
export interface TagTotal {
  tag: string
  /** Money out, in positive cents. */
  spentCents: number
  /** Money in (refunds, money back), in positive cents. */
  receivedCents: number
  count: number
  firstDate: string
  lastDate: string
}

/** The days tagTotals reads with no dates given: every transaction there could be. */
const ALL_TIME = { start: '1900-01-01', end: '9999-12-31' }

/**
 * Every tag in use between two dates (all time without them), with what its
 * transactions came to, the most spent first. It counts what every other
 * total counts (categoryTotals.ts): no transfers between the owner's
 * accounts, nothing left out of totals or on a hidden account, and pending
 * charges only when the owner counts them. A tag labels a whole transaction,
 * so a split one counts in full.
 */
export async function tagTotals(
  db: Db,
  { start, end }: z.infer<typeof tagTotalsInputSchema>,
  includePending: boolean,
): Promise<TagTotal[]> {
  const range = { start: start ?? ALL_TIME.start, end: end ? addDays(end, 1) : ALL_TIME.end }
  const { rows } = await db.query<TagTotal>(
    `SELECT tag,
       coalesce(sum(t.amount_cents) FILTER (WHERE t.amount_cents > 0), 0)::bigint AS "spentCents",
       coalesce(-sum(t.amount_cents) FILTER (WHERE t.amount_cents < 0), 0)::bigint AS "receivedCents",
       count(*)::int AS count,
       min(t.date) AS "firstDate", max(t.date) AS "lastDate"
     FROM (SELECT t.tags, t.amount_cents, t.date ${WHOLE_IN_RANGES_SQL} AND ${countedSql()}) t
     CROSS JOIN LATERAL unnest(t.tags) AS tag
     GROUP BY tag
     ORDER BY "spentCents" DESC, tag`,
    rangeParams([range], includePending),
  )
  return rows
}
