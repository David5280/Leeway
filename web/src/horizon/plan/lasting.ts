// How long the owner's money would last if their pay stopped: on what they
// have now, once today's card payments are made, and with the emergency fund
// the plan ends on. Each two ways: living as usual, and paying only what has
// to be paid. Pure.

import { CUSHION, FUND } from '../../../../server/src/domain/horizon/ownersList'
import { DAYS_PER_MONTH } from '../../../../server/src/lib/periods'
import { plural } from '../../../../server/src/lib/words'
import type { Bill } from '../../api/client'
import type { EmergencyView } from '../../lib/emergencyText'
import type { Horizon } from '../outcome'

/** One standing the owner could be in when pay stops. */
export interface Standing {
  at: 'now' | 'paid' | 'full'
  cents: number
  /** Days it lasts living as usual. */
  usualDays: number
  /** Days it lasts paying only what has to be paid. */
  leastDays: number
}

export interface NoPay {
  /** What has to be paid each month whatever happens: essentials, bills and card minimums. */
  leastCents: number
  standings: Standing[]
  /** The month from now the fund is full; null when the plan never gets there. */
  fullIn: number | null
}

const sum = (cents: number[]) => cents.reduce((all, one) => all + one, 0)

/** The bills that have to be paid and essential spending leaves out, a loan filed under debt among them. */
function otherBillsCents(bills: Bill[], essentialIds: string[] | null): number {
  // With no categories known, essentials already are the bills or all spending.
  if (essentialIds === null) return 0
  return sum(
    bills
      .filter((bill) => bill.kind === 'bill')
      .filter(({ categoryId }) => categoryId === null || !essentialIds.includes(categoryId))
      .map((bill) => bill.monthlyCents),
  )
}

/** Null when there is no cash to count, or too little known to say what a month takes. */
export function noPay(
  ahead: NonNullable<Horizon['ahead']>,
  fund: EmergencyView | null,
  bills: Bill[],
): NoPay | null {
  const { facts, choice, plan, usual } = ahead
  if (!usual || !fund?.essentials) return null
  const cashCents = sum(fund.accounts.map((account) => Math.max(0, account.balanceCents ?? 0)))
  if (cashCents === 0) return null

  const minimums = sum(facts.debts.map((debt) => debt.minimumCents))
  const needs = fund.essentials.cents + otherBillsCents(bills, fund.essentials.categoryIds)
  // Living as usual takes the musts at the least.
  const lives = Math.max(
    needs,
    usual.billsCents + usual.everydayCents + usual.yearlyCents + usual.bigCents,
  )
  const standing = (at: Standing['at'], cents: number, owedCents: number): Standing => {
    const lasts = (monthlyCents: number) =>
      Math.floor((cents / (monthlyCents + owedCents)) * DAYS_PER_MONTH)
    return { at, cents, usualDays: lasts(lives), leastDays: lasts(needs) }
  }
  const standings = [standing('now', cashCents, minimums)]
  if (choice.toCardsCents > 0 && choice.toCardsCents < cashCents)
    standings.push(standing('paid', cashCents - choice.toCardsCents, minimums))
  const { cards = null, fund: fullIn = null } = plan.doneIn
  const toFill = facts.goals.filter(({ id }) => id === CUSHION || id === FUND)
  if (fullIn !== null && toFill.length > 0) {
    const fullCents = fund.savedCents + sum(toFill.map((goal) => goal.remainingCents))
    // Cards the plan clears first ask for no minimum by then.
    standings.push(standing('full', fullCents, cards !== null && cards <= fullIn ? 0 : minimums))
  }
  return { leastCents: needs + minimums, standings, fullIn }
}

/** From this many days on, weeks say it better, and from the other, months. */
const WEEKS_FROM = 14
const MONTHS_FROM = 75

/** "9 days", "7 weeks" or "4 months", never more than there is. */
export function lasting(days: number): string {
  if (days < WEEKS_FROM) return plural(days, 'day')
  if (days < MONTHS_FROM) return plural(Math.floor(days / 7), 'week')
  return plural(Math.floor(days / DAYS_PER_MONTH), 'month')
}

/** "3 to 7 weeks", "5 weeks to 2 months", or only the one when they are the same. */
export function between(least: number, most: number): string {
  const [from, to] = [lasting(least), lasting(most)]
  if (from === to) return to
  const [count, unit] = from.split(' ')
  return to.endsWith(` ${unit}`) ? `${count} to ${to}` : `${from} to ${to}`
}
