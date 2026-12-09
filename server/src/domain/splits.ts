// Splitting a transaction: parts of it filed under other categories, the
// rest staying under its own (migrations/050_transaction_splits.sql). Every
// total reads the parts through the transaction_lines view, so a split
// changes budgets, spending and reports alike, with no second figure to keep.

import { z } from 'zod'
import type { Db } from '../db/pool.js'
import { AppError } from '../errors.js'
import { assertCategoryExists } from './categories.js'
import { getTransaction, type Transaction } from './transactions.js'

/** At most this many parts besides the rest: a receipt, not a ledger. */
export const MAX_PARTS = 9

/** One part: its category (null to leave it unfiled) and the amount carved out. */
export const splitPartSchema = z.object({
  categoryId: z.uuid().nullable(),
  /** Positive cents of the transaction's own direction: money out for a charge, in for a refund. */
  amountCents: z.number().int().positive(),
})

export type SplitPart = z.infer<typeof splitPartSchema>

/**
 * Why these parts cannot split a transaction of this amount, or null when
 * they can: they must leave something for the rest, so the transaction's
 * own category keeps a share and the parts never claim more than was spent.
 */
export function splitProblem(amountCents: number, parts: readonly SplitPart[]): string | null {
  if (amountCents === 0) return 'A transaction of nothing cannot be split'
  const carved = parts.reduce((sum, part) => sum + part.amountCents, 0)
  if (carved >= Math.abs(amountCents)) {
    return 'The parts must add up to less than the whole, leaving the rest in its own category'
  }
  return null
}

/**
 * Splits a transaction into these parts, replacing any it had; none puts it
 * back whole. Each part's amount takes the transaction's sign, so a refund
 * splits into refunds. Returns the transaction as shown.
 */
export async function splitTransaction(
  db: Db,
  id: string,
  parts: readonly SplitPart[],
): Promise<Transaction> {
  const tx = await getTransaction(db, id)
  const problem = parts.length > 0 ? splitProblem(tx.amountCents, parts) : null
  if (problem) throw new AppError('invalid_input', problem)
  for (const categoryId of new Set(parts.map((part) => part.categoryId))) {
    if (categoryId) await assertCategoryExists(db, categoryId)
  }
  const sign = Math.sign(tx.amountCents)
  await db.query('DELETE FROM transaction_splits WHERE transaction_id = $1', [id])
  if (parts.length > 0) {
    await db.query(
      `INSERT INTO transaction_splits (transaction_id, category_id, amount_cents, position)
       SELECT $1, * FROM unnest($2::uuid[], $3::bigint[], $4::int[])`,
      [
        id,
        parts.map((part) => part.categoryId),
        parts.map((part) => sign * part.amountCents),
        parts.map((_, position) => position),
      ],
    )
  }
  return getTransaction(db, id)
}
