// Payments that end, like a car loan's: once the last is made its money is the
// owner's again, and it is no part of what they live on. Pure.

import type { IsoDate } from '../../lib/dates.js'
import type { Bill } from '../bills.js'
import { monthsUntil } from '../savings/debtFreeBy.js'

export interface Ending {
  billId: string
  name: string
  monthlyCents: number
  /** The day the last one is due. */
  lastDueOn: IsoDate
  /** Months from today until it is made. */
  inMonths: number
  /** Its payments are filed as spending, so what is lived on now holds them. */
  inSpending: boolean
}

/** The bills with a last payment, soonest first. `movesMoney` holds the categories that are no spending. */
export function endingsOf(
  bills: Bill[],
  movesMoney: ReadonlySet<string>,
  today: IsoDate,
): Ending[] {
  return bills
    .flatMap(({ id, name, monthlyCents, lastDueOn, categoryId }): Ending[] =>
      lastDueOn === null
        ? []
        : [
            {
              billId: id,
              name,
              monthlyCents,
              lastDueOn,
              inMonths: Math.max(0, monthsUntil(today, lastDueOn)),
              inSpending: categoryId === null || !movesMoney.has(categoryId),
            },
          ],
    )
    .sort((a, b) => a.lastDueOn.localeCompare(b.lastDueOn))
}

/** What is spent a month now, less the payments that have ended this many months from now. */
export function spendingIn(nowCents: number, endings: Ending[], months: number): number {
  return endings
    .filter((one) => one.inSpending && one.inMonths <= months)
    .reduce((left, one) => Math.max(0, left - one.monthlyCents), nowCents)
}

/** Words a loan or a plan paid off over time goes by. */
const LOAN_WORDS =
  /\b(loan|loans|mortgage|mtg|financ(?:e|ing)|lending|lease|heloc|installments?|affirm|klarna|afterpay|navient|nelnet|mohela|sallie)\b/i

/** A bill that reads like a loan: it ends some day, whether or not Leeway knows when. */
export const readsLikeLoan = ({
  name,
  matchPattern,
}: Pick<Bill, 'name' | 'matchPattern'>): boolean =>
  LOAN_WORDS.test(name) || LOAN_WORDS.test(matchPattern ?? '')
