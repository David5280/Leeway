// Whether the owner's cards are going down: what each of the last few
// paychecks put on them against what it paid, so new charges that outrun the
// payments show, which a payoff date (payoffPlans.ts) cannot. That date
// assumes new charges are paid off each month.
//
// Counted from posted transactions on the cards a bank feeds, the same ones
// net worth's past is rebuilt from, so what is owed now less the change is
// what was owed then. A refund takes charges back and a returned payment
// takes the payment back; interest and fees are charges. Pending ones wait,
// as the balance does not show them yet.

import type { Db } from '../db/pool.js'
import { daysBetween, type IsoDate } from '../lib/dates.js'
import { isCounted } from './accountSharing.js'
import { listAccounts } from './accounts.js'
import { isPaymentSql } from './cardCharges.js'
import { cardInterestTotal } from './cardInterest.js'
import { MOVED_BALANCE_SQL } from './netWorthRebuild.js'
import { recentPeriods } from './playbook/history.js'
import { readPaySchedule } from './playbook/payPeriod.js'
import type { Playbook } from './playbook/read.js'
import type { Window } from './playbook/window.js'
import type { Settings } from './settings.js'
import { CARD_PAYMENT_CODE } from './transfers.js'

/** How many pay periods are compared, the one still running included. */
export const DIRECTION_PERIODS = 4

/** The average month, for a share of a month's interest. */
const DAYS_A_MONTH = 365 / 12

/** One pay period's card charges and payments; the one still running counts so far. */
export interface CardPeriod extends Window {
  current: boolean
  /** Charges, interest and fees, less refunds. */
  chargedCents: number
  /** Payments, less any the bank sent back. */
  paidCents: number
}

/** What can still go on the cards in a pay period before they stop going down. */
export interface CardRoom {
  /** The next paycheck's, its plan worked out just before it lands; else this one's. */
  next: boolean
  /** The payday its pay period starts on. */
  payday: IsoDate
  /** The payday it ends on. */
  until: IsoDate
  /** What the paycheck plan pays the cards, or what was paid already when that is more. */
  paysCents: number
  /** Put on them in it so far. */
  chargedCents: number
  /** About what interest will still add before it ends. */
  interestCents: number
  /** What is left of the payments after both; below zero when the cards are going up. */
  roomCents: number
}

export interface CardDirection {
  /** Owed on the cards now. */
  owedCents: number
  /** Owed when the first period began. */
  startedCents: number
  /** How much more is owed than then; below zero when the cards came down. */
  changeCents: number
  /** Oldest first, ending with the one still running. */
  periods: CardPeriod[]
  /** For the next paycheck once it is planned, else this one; null when the plan pays the cards nothing. */
  room: CardRoom | null
}

/** Each window's charges and payments on the cards, in the windows' order. */
async function readFlows(
  db: Db,
  cardIds: string[],
  windows: Window[],
): Promise<Pick<CardPeriod, 'chargedCents' | 'paidCents'>[]> {
  const { rows } = await db.query<{ n: number; charged: string; paid: string }>(
    `SELECT w.n::int AS n,
       COALESCE(sum(t.amount_cents) FILTER (WHERE NOT t.payment), 0) AS charged,
       COALESCE(-sum(t.amount_cents) FILTER (WHERE t.payment), 0) AS paid
     FROM unnest($1::date[], $2::date[]) WITH ORDINALITY AS w(start_date, end_date, n)
     LEFT JOIN (
       SELECT t.date, t.amount_cents, ${isPaymentSql('$4')} AS payment
       FROM (SELECT * FROM transactions WHERE ${MOVED_BALANCE_SQL}) t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.account_id = ANY($3::uuid[])
     ) t ON t.date >= w.start_date AND t.date < w.end_date
     GROUP BY w.n ORDER BY w.n`,
    [windows.map((w) => w.start), windows.map((w) => w.end), cardIds, CARD_PAYMENT_CODE],
  )
  return rows.map((row) => ({ chargedCents: Number(row.charged), paidCents: Number(row.paid) }))
}

/** The first day any of the cards has a transaction; null with none. */
async function firstSeen(db: Db, cardIds: string[]): Promise<IsoDate | null> {
  const { rows } = await db.query<{ first: IsoDate | null }>(
    'SELECT min(date) AS first FROM transactions WHERE account_id = ANY($1::uuid[])',
    [cardIds],
  )
  return rows[0]!.first
}

/**
 * What can still go on the cards before they stop going down: the next
 * paycheck's once its plan is worked out (ahead.ts), else this one's. Pure.
 */
export function cardRoom(
  playbook: Pick<Playbook, 'today' | 'plan' | 'split' | 'ahead'>,
  cardIds: ReadonlySet<string>,
  soFar: Pick<CardPeriod, 'chargedCents' | 'paidCents'>,
  monthlyInterestCents: number,
): CardRoom | null {
  const { today, plan, split, ahead } = playbook
  const debts = ahead?.debts ?? split?.lines.filter((line) => line.kind === 'debt') ?? []
  const plannedCents = debts
    .filter((debt) => debt.accountId !== null && cardIds.has(debt.accountId))
    .reduce((sum, debt) => sum + debt.amountCents, 0)
  const payday = ahead?.payday ?? plan.periodStart
  const until = ahead?.nextPayday ?? plan.nextPayday
  const { chargedCents, paidCents } = ahead ? { chargedCents: 0, paidCents: 0 } : soFar
  const paysCents = Math.max(plannedCents, paidCents)
  if (paysCents <= 0) return null
  // Interest already charged is in the charges; only the days left can add more.
  const daysLeft = daysBetween(payday > today ? payday : today, until)
  const interestCents = Math.round((monthlyInterestCents * daysLeft) / DAYS_A_MONTH)
  const roomCents = paysCents - chargedCents - interestCents
  return { next: ahead !== null, payday, until, paysCents, chargedCents, interestCents, roomCents }
}

/**
 * Whether the cards are going down over the last pay periods. Null without a
 * card a bank feeds, a pay schedule, two periods of history to compare, or
 * anything owed, charged or paid.
 */
export async function readCardDirection(
  db: Db,
  settings: Settings,
  playbook: Playbook,
): Promise<CardDirection | null> {
  const { today } = playbook
  const accounts = await listAccounts(db)
  const cards = accounts.filter(
    (account) => account.kind === 'credit_card' && isCounted(account) && !account.manual,
  )
  const cardIds = cards.map((card) => card.id)
  const first = cardIds.length > 0 ? await firstSeen(db, cardIds) : null
  const pay = await readPaySchedule(db, settings, today)
  if (first === null || pay === null) return null
  // A period from before the bank's history began would count only part of itself.
  const windows = recentPeriods(pay, today)
    .slice(0, DIRECTION_PERIODS)
    .filter((window) => window.start >= first)
    .reverse()
  if (windows.length < 2) return null
  const flows = await readFlows(db, cardIds, windows)
  const periods = windows.map((window, i) => ({
    ...window,
    current: window.end > today,
    ...flows[i]!,
  }))
  const owedCents = cards.reduce((sum, card) => sum + (card.balanceCents ?? 0), 0)
  const changeCents = periods.reduce((sum, one) => sum + one.chargedCents - one.paidCents, 0)
  if (owedCents <= 0 && periods.every((one) => one.chargedCents === 0 && one.paidCents === 0)) {
    return null
  }
  const { monthlyInterestCents } = cardInterestTotal(cards)
  return {
    owedCents,
    startedCents: owedCents - changeCents,
    changeCents,
    periods,
    room: cardRoom(playbook, new Set(cardIds), periods.at(-1)!, monthlyInterestCents),
  }
}
