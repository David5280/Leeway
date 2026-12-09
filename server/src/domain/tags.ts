// Tags: the owner's own labels on transactions, like "vacation" or "wedding",
// that cut across categories (migrations/051_transaction_tags.sql). A tag
// lives only on the transactions it labels, so the tags in use, and what each
// came to, are always read from them: there is no second list to keep in step.

import { z } from 'zod'
import type { Db } from '../db/pool.js'
import { isoDateSchema, tagSchema } from '../lib/schemas.js'
import { countedSql } from './counted.js'
import { getTransaction, type Transaction } from './transactions.js'

/** At most this many tags on one transaction: labels, not a description. */
export const MAX_TAGS = 10

/** A transaction's tags, each once, in the order given. */
export const tagsSchema = z
  .array(tagSchema)
  .max(MAX_TAGS)
  .transform((tags) => [...new Set(tags)])

/** Replaces a transaction's tags; none clears them. */
export async function setTags(db: Db, id: string, tags: readonly string[]): Promise<Transaction> {
  // Read first, so an unknown id is a not found rather than a silent no-op.
  await getTransaction(db, id)
  await db.query('UPDATE transactions SET tags = $2, updated_at = now() WHERE id = $1', [id, tags])
  return getTransaction(db, id)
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

/**
 * Every tag in use between two dates (all time without them), with what its
 * transactions came to, the most spent first. A tag labels a whole
 * transaction, so a split one counts in full. Transfers between the owner's
 * accounts and transactions left out of totals count toward nothing.
 */
export async function tagTotals(
  db: Db,
  { start, end }: z.infer<typeof tagTotalsInputSchema>,
): Promise<TagTotal[]> {
  const { rows } = await db.query<TagTotal>(
    `SELECT tag,
       coalesce(sum(t.amount_cents) FILTER (WHERE t.amount_cents > 0), 0)::bigint AS "spentCents",
       coalesce(-sum(t.amount_cents) FILTER (WHERE t.amount_cents < 0), 0)::bigint AS "receivedCents",
       count(*)::int AS count,
       min(t.date) AS "firstDate", max(t.date) AS "lastDate"
     FROM transactions t
     CROSS JOIN LATERAL unnest(t.tags) AS tag
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE NOT t.excluded AND ${countedSql()}
       AND ($1::date IS NULL OR t.date >= $1) AND ($2::date IS NULL OR t.date <= $2)
     GROUP BY tag
     ORDER BY "spentCents" DESC, tag`,
    [start ?? null, end ?? null],
  )
  return rows
}
