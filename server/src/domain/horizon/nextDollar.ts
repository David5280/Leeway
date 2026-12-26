// What the next spare dollar earns, or saves, over a year in each place it
// could go, so a suggestion can show why it won and what it won against. Pure.
//
// Paying a debt down earns its interest rate, for sure. Savings earn the rate
// the idle cash check assumes. Investing has no sure rate, so it carries the
// range the retirement projection uses. Leeway names kinds of moves, never a
// stock or a fund.
//
// A statement still free of interest leads even beside a card at a higher
// rate: left unpaid it costs its own rate, and on most cards every new
// purchase then costs interest from the day it is made too.

import { ASSUMED_SAVINGS_APY_PERCENT } from '../idleCash.js'
import type { SplitDebt } from '../playbook/split.js'
import type { RetirementAssumptions } from '../retirement/assumptions.js'
import { caseReturns } from '../retirement/projection.js'

export type DollarUseKind = 'free_statement' | 'debt' | 'invest' | 'savings'

export interface DollarUse {
  kind: DollarUseKind
  /** The card or loan; null for savings and investing. */
  accountId: string | null
  name: string | null
  /** Earned or saved in a year on each dollar, in percent. For investing, a middle guess. */
  percent: number
  /** The low and high of a use with no sure rate; null for one that is certain. */
  range: { low: number; high: number } | null
}

/** Two uses this close, in percentage points, are a toss-up. */
export const CLOSE_POINTS = 1

const percentOf = (debt: SplitDebt) => debt.aprBps! / 100

/** The places the next dollar could go, best first. A debt with no known rate is left out. */
export function nextDollarUses(
  debts: SplitDebt[],
  { returnPercent }: Pick<RetirementAssumptions, 'returnPercent'>,
): DollarUse[] {
  const rated = debts.filter((debt) => debt.aprBps !== null)
  const useOf = (kind: DollarUseKind) => (debt: SplitDebt) => ({
    kind,
    accountId: debt.accountId,
    name: debt.name,
    percent: percentOf(debt),
    range: null,
  })
  const free = rated.filter((debt) => debt.startsCharging).map(useOf('free_statement'))
  const carried = rated.filter((debt) => debt.paydownCents > 0).map(useOf('debt'))
  const { low, high } = caseReturns(returnPercent)
  const others: DollarUse[] = [
    ...carried,
    { kind: 'invest', accountId: null, name: null, percent: returnPercent, range: { low, high } },
    {
      kind: 'savings',
      accountId: null,
      name: null,
      percent: ASSUMED_SAVINGS_APY_PERCENT,
      range: null,
    },
  ]
  const byWorth = (a: DollarUse, b: DollarUse) => b.percent - a.percent
  return [...free.sort(byWorth), ...others.sort(byWorth)]
}

/** Whether the best use only just beats the next, so either is a fine choice. */
export function isClose([first, second]: DollarUse[]): boolean {
  if (!first || !second || first.kind === 'free_statement') return false
  return first.percent - second.percent <= CLOSE_POINTS
}
