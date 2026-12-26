// Changing a transaction: its category, note and whether it counts, and, for
// one entered by hand, its date, name and amount.

import { z } from 'zod'
import type { Db } from '../db/pool.js'
import { AppError } from '../errors.js'
import { isoDateSchema } from '../lib/schemas.js'
import { assertCategoryExists } from './categories.js'
import { recategorize } from './categorize.js'
import { getTransaction, type Transaction } from './transactions.js'

/**
 * Sets the category of transactions by hand. A manual choice sticks: rules
 * and syncs never override it. Passing null hands them back to the rules.
 * Either way the transactions around them are filed again, since a side of a
 * transfer filed as something else no longer pairs (see transferPairs.ts).
 */
export async function setCategory(
  db: Db,
  ids: string[],
  categoryId: string | null,
): Promise<number> {
  if (categoryId) await assertCategoryExists(db, categoryId)
  const { rowCount } = await db.query(
    `UPDATE transactions SET category_id = $2, category_source = $3, updated_at = now()
     WHERE id = ANY($1::uuid[])`,
    [ids, categoryId, categoryId ? 'manual' : null],
  )
  await recategorize(db, ids)
  return rowCount ?? 0
}

/** The fields whose change can pair a transaction with another, or unpair it. */
const PAIRING_FIELDS = ['date', 'name', 'amountCents', 'excluded'] as const

export const transactionPatchSchema = z
  .object({
    categoryId: z.uuid().nullable(),
    note: z.string().max(500).nullable(),
    /** Excluded transactions count toward nothing (duplicates, reimbursed costs). */
    excluded: z.boolean(),
    // Only for transactions entered by hand.
    date: isoDateSchema,
    name: z.string().trim().min(1).max(200),
    amountCents: z.number().int(),
  })
  .partial()

export async function updateTransaction(
  db: Db,
  id: string,
  patch: z.infer<typeof transactionPatchSchema>,
): Promise<Transaction> {
  const tx = await getTransaction(db, id)
  const manualOnly = (['date', 'name', 'amountCents'] as const).filter(
    (k) => patch[k] !== undefined,
  )
  if (!tx.manual && manualOnly.length) {
    throw new AppError(
      'invalid_input',
      `${manualOnly.join(', ')} come from the bank and cannot be edited; add a note or exclude it instead`,
    )
  }
  await db.query(
    `UPDATE transactions SET
       note = CASE WHEN $2 THEN $3 ELSE note END,
       excluded = coalesce($4, excluded),
       date = coalesce($5, date),
       name = coalesce($6, name),
       amount_cents = coalesce($7, amount_cents),
       updated_at = now()
     WHERE id = $1`,
    [
      id,
      patch.note !== undefined,
      patch.note ?? null,
      patch.excluded ?? null,
      patch.date ?? null,
      patch.name ?? null,
      patch.amountCents ?? null,
    ],
  )
  if (patch.categoryId !== undefined) await setCategory(db, [id], patch.categoryId)
  if (PAIRING_FIELDS.some((field) => patch[field] !== undefined)) {
    // Its pairing may change, so it and the side it was paired with are filed again.
    await recategorize(db, [id, ...(tx.transfer ? [tx.transfer.id] : [])])
  }
  return getTransaction(db, id)
}
