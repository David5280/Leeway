// Payment plans as the owner enters them (060_payment_plans.sql).

import { z } from 'zod'
import type { Db } from '../../db/pool.js'
import { AppError, notFound } from '../../errors.js'
import type { IsoDate } from '../../lib/dates.js'
import { isoDateSchema } from '../../lib/schemas.js'
import type { Account } from '../accounts.js'
import type { PaymentPlan } from './plan.js'

/** The SQL that reads an account's plans, oldest first, for any query over accounts `a`. */
export const PAYMENT_PLANS_COLUMN = `
  (SELECT coalesce(json_agg(json_build_object(
     'id', p.id, 'accountId', p.account_id, 'name', p.name, 'amountCents', p.amount_cents,
     'months', p.months, 'startedOn', p.started_on) ORDER BY p.started_on, p.created_at), '[]')
   FROM payment_plans p WHERE p.account_id = a.id)`

export const planInputSchema = z.object({
  accountId: z.uuid(),
  name: z.string().trim().min(1, 'Give the plan a name').max(80, 'Keep the name to 80 characters'),
  amountCents: z.number().int().positive('Enter what the purchase cost'),
  months: z.number().int().min(2, 'A plan runs 2 months or more').max(60, 'Up to 60 months'),
  startedOn: isoDateSchema,
})

export type PlanInput = z.infer<typeof planInputSchema>

/** Refuses a plan Leeway could not keep up with, or one it has already. */
function assertPlanFits(account: Account, input: PlanInput, today: IsoDate): void {
  if (account.kind !== 'credit_card') {
    throw new AppError('invalid_input', 'A 0% plan goes on a credit card')
  }
  if (!account.bankDetails?.lastStatementDate) {
    throw new AppError(
      'invalid_input',
      `The bank sends no statement dates for ${account.name}, so Leeway can’t follow a plan on it`,
    )
  }
  if (input.startedOn > today) {
    throw new AppError('invalid_input', 'Use the day of the purchase, today or earlier')
  }
  const known = account.paymentPlans.some(
    (plan) => plan.amountCents === input.amountCents && plan.startedOn === input.startedOn,
  )
  if (known) throw new AppError('conflict', 'That purchase is on a plan already')
}

/** Keeps a purchase as on a 0% payment plan on this card. */
export async function addPlan(
  db: Db,
  account: Account,
  input: PlanInput,
  today: IsoDate,
): Promise<PaymentPlan> {
  assertPlanFits(account, input, today)
  const { accountId, name, amountCents, months, startedOn } = input
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO payment_plans (account_id, name, amount_cents, months, started_on)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [accountId, name, amountCents, months, startedOn],
  )
  return { id: rows[0]!.id, ...input }
}

/** Takes a plan off, so the whole statement counts again. */
export async function removePlan(db: Db, id: string): Promise<void> {
  const { rowCount } = await db.query('DELETE FROM payment_plans WHERE id = $1', [id])
  if (rowCount === 0) throw notFound('Payment plan')
}

/** Stops asking whether this purchase is on a plan. */
export async function refusePlan(db: Db, transactionId: string): Promise<void> {
  await db.query(
    `INSERT INTO payment_plan_refusals (transaction_id)
     SELECT id FROM transactions WHERE id = $1 ON CONFLICT DO NOTHING`,
    [transactionId],
  )
}
