// What to pay with: which cards charge interest on a new purchase from the
// day it is made, which cost nothing, and what using the first kind costs.
//
// A card that carries a balance past its due date charges on new purchases
// at once; on most cards the free weeks come back only when a statement is
// paid in full. A card that carries nothing stays free as long as its whole
// statement is paid by its due date. Whether one carries a balance is read
// where the paycheck plan reads it (playbook/splitDebts.ts), so the two never
// disagree.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { DAYS_PER_MONTH } from '../lib/periods.js'
import { listAccounts, type Account } from './accounts.js'
import { isCounted } from './accountSharing.js'
import { listBills, type Bill } from './bills.js'
import { billsOnCards } from './cardBills.js'
import { isPaymentSql } from './cardCharges.js'
import { interestOnBalance } from './cardInterest.js'
import type { DateRange } from './categoryTotals.js'
import { paidSinceStatements } from './liabilities/cardDue.js'
import { firstTransactionDay } from './monthlyTotals.js'
import { debtTerms, hasUnknownOffer } from './playbook/splitDebts.js'
import { usualDaysOf } from './profile/usualDays.js'
import { CARD_PAYMENT_CODE } from './transfers.js'

/** What the cost of paying with a card is worked out on, in cents. */
const EACH_CENTS = 10_000

/** A card that charges interest on a new purchase from the day it is made. */
export interface ChargingCard {
  accountId: string
  name: string
  /** Null until the owner or the bank gives the rate, and then so are the costs. */
  aprPercent: number | null
  /** What each $100 put on it costs for every month it stays there. */
  perHundredCents: number | null
  /** Purchases put on it in a usual month, less refunds. */
  monthlyCents: number
  /** What those cost in a year, even when each month's are paid off. */
  yearlyCents: number | null
  /** The bills charged to it, the dearest a month first: one change to each moves it for good. */
  bills: BillOnCard[]
}

/** A tracked bill that goes on a card, and what it comes to in a month. */
export type BillOnCard = Pick<Bill, 'id' | 'name' | 'monthlyCents'>

/** A card whose purchases cost nothing while each statement is paid in full. */
export interface FreeCard {
  accountId: string
  name: string
  monthlyCents: number
  /** What is left to pay of its latest statement, and by when, for it to stay free. */
  statementCents: number
  payBy: IsoDate | null
}

export interface PayWith {
  charging: ChargingCard[]
  free: FreeCard[]
  /** Whether there is a checking account to pay from. */
  checking: boolean
  /** What the usual purchases on the cards that charge cost in a year. */
  yearlyCents: number
}

/** A card as its bank and the usual month show it. */
type CardFacts = Pick<
  Account,
  | 'id'
  | 'name'
  | 'aprPercent'
  | 'balanceCents'
  | 'bankDetails'
  | 'minimumPaymentCents'
  | 'paymentPlans'
> & { paidCents: number; monthlyCents: number; bills: BillOnCard[] }

/**
 * A usual month of purchases, each month's paid off by its end, waits half a
 * month on average: half a month's interest, twelve times a year.
 */
const yearOfInterest = (monthInterestCents: number) => monthInterestCents * 6

const most = (a: { monthlyCents: number }, b: { monthlyCents: number }) =>
  b.monthlyCents - a.monthlyCents

/** Sorts the owner's cards into those that charge on a new purchase and those that do not. Pure. */
export function payWith(cards: CardFacts[], checking: boolean, today: IsoDate): PayWith {
  const charging: ChargingCard[] = []
  const free: FreeCard[] = []
  for (const card of cards) {
    const { id: accountId, name, aprPercent, monthlyCents, bankDetails } = card
    // The dates only say which minimum is due now, which does not matter here.
    const terms = debtTerms(card, card.paidCents, today, today)
    if (terms.paydownCents === 0 && !bankDetails?.isOverdue) {
      // New purchases may not share a 0% offer's rate, and the bank does not say.
      if (hasUnknownOffer(card)) continue
      const { statementCents } = terms
      const payBy = statementCents > 0 ? (bankDetails?.nextPaymentDueDate ?? null) : null
      free.push({ accountId, name, monthlyCents, statementCents, payBy })
      continue
    }
    const costOf = (cents: number) =>
      aprPercent === null ? null : interestOnBalance(cents, Math.round(aprPercent * 100))
    const monthInterest = costOf(monthlyCents)
    charging.push({
      accountId,
      name,
      aprPercent,
      perHundredCents: costOf(EACH_CENTS),
      monthlyCents,
      yearlyCents: monthInterest === null ? null : yearOfInterest(monthInterest),
      bills: card.bills,
    })
  }
  return {
    charging: charging.sort(most),
    free: free.sort(most),
    checking,
    yearlyCents: charging.reduce((sum, card) => sum + (card.yearlyCents ?? 0), 0),
  }
}

/** Purchases on each card over these days, less refunds, by account id. The bank's own charges are left out. */
async function readPurchases(
  db: Db,
  cardIds: string[],
  ranges: DateRange[],
): Promise<Map<string, number>> {
  const { rows } = await db.query<{ accountId: string; cents: number }>(
    `SELECT t.account_id AS "accountId", sum(t.amount_cents)::bigint AS cents
     FROM unnest($2::date[], $3::date[]) AS r(start_date, end_date)
     JOIN transactions t ON t.date >= r.start_date AND t.date < r.end_date
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.account_id = ANY($1::uuid[]) AND NOT t.excluded AND NOT ${isPaymentSql('$4')}
       AND coalesce(t.provider_category_detailed, '') NOT LIKE 'BANK_FEES%'
     GROUP BY t.account_id`,
    [cardIds, ranges.map((r) => r.start), ranges.map((r) => r.end), CARD_PAYMENT_CODE],
  )
  return new Map(rows.map((row) => [row.accountId, row.cents]))
}

/** The tracked bills on each of these cards, by account id, the dearest a month first. */
async function readBillsOn(
  db: Db,
  cards: Account[],
  today: IsoDate,
): Promise<Map<string, BillOnCard[]>> {
  const bills = billsOnCards(await listBills(db, today), cards).sort(most)
  const byCard = new Map<string, BillOnCard[]>(cards.map((card) => [card.id, []]))
  for (const { accountId, id, name, monthlyCents } of bills) {
    byCard.get(accountId)!.push({ id, name, monthlyCents })
  }
  return byCard
}

/** What to pay with today. The usual month is the last three ordinary ones, the holidays aside. */
export async function readPayWith(db: Db, today: IsoDate): Promise<PayWith> {
  const accounts = (await listAccounts(db)).filter(isCounted)
  const cards = accounts.filter((account) => account.kind === 'credit_card')
  const paid = await paidSinceStatements(db, cards, today)
  const usual = usualDaysOf(today, null, await firstTransactionDay(db))
  const purchases = usual
    ? await readPurchases(
        db,
        cards.map((card) => card.id),
        usual.ranges,
      )
    : new Map<string, number>()
  const perMonth = DAYS_PER_MONTH / (usual?.days ?? 1)
  const bills = await readBillsOn(db, cards, today)
  const facts = cards.map((card) => ({
    ...card,
    bills: bills.get(card.id)!,
    paidCents: paid.get(card.id) ?? 0,
    monthlyCents: Math.max(0, Math.round((purchases.get(card.id) ?? 0) * perMonth)),
  }))
  const checking = accounts.some((account) => account.kind === 'checking')
  return payWith(facts, checking, today)
}
