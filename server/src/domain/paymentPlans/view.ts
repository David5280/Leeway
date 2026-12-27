// The owner's 0% payment plans as every screen and assistant reads them: each
// with what is left, the purchase whose card's minimum gives a plan away, and
// the purchases one could be made of.

import type { Db } from '../../db/pool.js'
import { addDays, addMonths, type IsoDate } from '../../lib/dates.js'
import { listAccounts, type Account } from '../accounts.js'
import { isPaymentSql } from '../cardCharges.js'
import { CARD_PAYMENT_CODE } from '../transfers.js'
import { LEAST_PLAN_CENTS, likelyPlan, type CardPurchase, type LikelyPlan } from './hint.js'
import { monthlyPayment, plansLeft, type PaymentPlan } from './plan.js'

/** A plan with payments still to come. */
export interface PlanView extends PaymentPlan {
  cardName: string
  monthlyCents: number
  /** Payments no statement has asked for yet, and what they come to. */
  paymentsLeft: number
  laterCents: number
  /** When the last payment is due; null while the bank gives the card no due date. */
  lastDueOn: IsoDate | null
}

export interface PaymentPlans {
  plans: PlanView[]
  /** A purchase whose card's minimum reads as a plan's, to ask the owner about; never taken as one. */
  asking: (LikelyPlan & { cardName: string }) | null
  /** Purchases big enough for a plan on cards that can hold one, newest first. */
  purchases: (CardPurchase & { cardName: string })[]
}

/** How far back a purchase can be picked from. */
const LOOK_BACK_DAYS = 120

async function readPurchases(db: Db, cards: Account[], today: IsoDate): Promise<CardPurchase[]> {
  const { rows } = await db.query<CardPurchase>(
    `SELECT t.id AS "transactionId", t.account_id AS "accountId",
       coalesce(t.merchant_name, t.name) AS name,
       t.amount_cents AS "amountCents", t.date
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.account_id = ANY($1::uuid[]) AND t.date >= $2 AND t.amount_cents >= $3
       AND NOT t.pending AND NOT t.excluded AND NOT ${isPaymentSql('$4')}
       AND NOT EXISTS (SELECT 1 FROM payment_plan_refusals r WHERE r.transaction_id = t.id)
     ORDER BY t.date DESC, t.amount_cents DESC`,
    [
      cards.map((card) => card.id),
      addDays(today, -LOOK_BACK_DAYS),
      LEAST_PLAN_CENTS,
      CARD_PAYMENT_CODE,
    ],
  )
  return rows
}

function viewsOf(card: Account): PlanView[] {
  const nextDue = card.bankDetails?.nextPaymentDueDate ?? null
  return plansLeft(card).map(({ billed: _billed, ...plan }) => ({
    ...plan,
    cardName: card.name,
    monthlyCents: monthlyPayment(plan),
    lastDueOn: nextDue && addMonths(nextDue, plan.paymentsLeft),
  }))
}

export async function readPaymentPlans(db: Db, today: IsoDate): Promise<PaymentPlans> {
  const accounts = await listAccounts(db, false)
  const cards = accounts.filter(
    (account) => account.kind === 'credit_card' && account.bankDetails?.lastStatementDate,
  )
  const names = new Map(cards.map((card) => [card.id, card.name]))
  const onCard = <T extends CardPurchase>(purchase: T) => ({
    ...purchase,
    cardName: names.get(purchase.accountId)!,
  })
  const taken = new Set(
    cards
      .flatMap((card) => card.paymentPlans)
      .map((plan) => `${plan.startedOn}|${plan.amountCents}`),
  )
  const purchases = (await readPurchases(db, cards, today)).filter(
    (one) => !taken.has(`${one.date}|${one.amountCents}`),
  )
  const likely = cards.map((card) => likelyPlan(card, purchases)).find((one) => one !== null)
  return {
    plans: cards.flatMap(viewsOf),
    asking: likely ? onCard(likely) : null,
    purchases: purchases.map(onCard),
  }
}
