// What was put on the owner's cards since payday and is still theirs to pay.
// A card spends money checking has not lost yet, so safe to spend takes it
// out as if it were already gone (cashFlow.ts), just as a purchase from
// checking lowers the cash itself.
//
// Purchases, fees and interest count, and a refund takes some back. A payment
// to the card is not a refund: it is money that already left checking. It
// counts by bringing the card's balance down, as a card never needs more than
// it is owed. Payments go to the oldest charges first, so what a card is still
// owed, less what the bills and the money plan already hold for it, is the
// most of the new charges left to cover. No dollar is held twice.
//
// A pending charge counts from the day it shows, as a pending charge on
// checking does (the bank's available balance has it out already). One the
// bank drops later stops counting then.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import type { Account } from './accounts.js'
import { PAID_IN_CODES } from './liabilities/cardDue.js'
import { CARD_PAYMENT_CODE } from './transfers.js'

/** One card's charges since payday that checking still has to cover. */
export interface CardCharge {
  accountId: string
  name: string
  amountCents: number
}

/** The charges since payday still to cover, card by card. */
export interface CardCharges {
  /** The payday they are counted from, that day included. */
  since: IsoDate
  cards: CardCharge[]
}

/** What the bank shows on one card since payday. */
export interface NewCharges {
  /** Charges less refunds; below zero when more came back than was spent. */
  netCents: number
  /** The charges still pending, which the card's balance may not show yet. */
  pendingCents: number
}

type Card = Pick<Account, 'id' | 'name' | 'balanceCents'>

/**
 * The SQL test for a card payment rather than spending, given a transaction
 * `t` and its category `c`: money in that is a payment, or a payment the bank
 * sent back. `paymentCode` is the parameter holding CARD_PAYMENT_CODE.
 */
export const isPaymentSql = (paymentCode: string) =>
  `((t.provider_category_detailed = ${paymentCode}
     OR (t.amount_cents < 0 AND (${PAID_IN_CODES} OR c.kind = 'transfer'))) IS TRUE)`

/** Charges less refunds, and the charges still pending, on each card from `since` on, by account id. */
export async function readNewCharges(
  db: Db,
  accountIds: string[],
  since: IsoDate,
): Promise<Map<string, NewCharges>> {
  if (accountIds.length === 0) return new Map()
  const { rows } = await db.query<{ accountId: string; net: string; pending: string }>(
    `SELECT t.account_id AS "accountId", sum(t.amount_cents) AS net,
       COALESCE(sum(t.amount_cents) FILTER (WHERE t.pending AND t.amount_cents > 0), 0) AS pending
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.account_id = ANY($1::uuid[]) AND t.date >= $2 AND NOT t.excluded
       AND NOT ${isPaymentSql('$3')}
     GROUP BY t.account_id`,
    [accountIds, since, CARD_PAYMENT_CODE],
  )
  return new Map(
    rows.map((row) => [
      row.accountId,
      { netCents: Number(row.net), pendingCents: Number(row.pending) },
    ]),
  )
}

/**
 * Each card's new charges still to cover: never more than it is owed beyond
 * `heldFor`, what is already set aside to pay it. A card with no balance from
 * its bank goes by its charges alone. Pure.
 */
export function chargesToCover(
  cards: Card[],
  charged: ReadonlyMap<string, NewCharges>,
  heldFor: ReadonlyMap<string, number>,
): CardCharge[] {
  return cards.flatMap(({ id, name, balanceCents }) => {
    const { netCents, pendingCents } = charged.get(id) ?? { netCents: 0, pendingCents: 0 }
    const owedCents = balanceCents === null ? netCents : Math.max(0, balanceCents) + pendingCents
    const amountCents = Math.min(netCents, owedCents - (heldFor.get(id) ?? 0))
    return amountCents > 0 ? [{ accountId: id, name, amountCents }] : []
  })
}
