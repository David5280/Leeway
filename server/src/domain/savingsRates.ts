// The savings rate month by month, counted as the profile's rate is
// (savings/rate.ts): money the bank labeled as moved to savings or
// investments, plus the payroll streams Leeway knows (a pension the owner
// entered, a 401(k), 457 or 403(b) a recent paystub shows, and the
// employer's match a recent confirmed paystub shows), out of each month's
// pay. Like the profile, the match is added to both what is saved and the
// pay it is a share of, so a typical month here reads as the profile's
// rate. A month's pay is the paychecks that landed in it (see
// pay/current.ts), never money from people, refunds or transfers in. Each
// payroll stream counts only from when it is known to exist, and the running
// month only in proportion to the pay it has seen so far
// (savings/payrollMonths.ts). A month that began before the bank history did
// is left off, since it holds only part of its pay. A month with no pay seen,
// or nothing saved that Leeway can see, has no rate rather than a rate of
// zero, since a payroll deduction it does not know never reaches the bank.
// There is no target until the owner sets one, so no month ever reads as
// falling short of one they did not choose.

import type { Db } from '../db/pool.js'
import { listAccounts } from './accounts.js'
import { currentPeriod } from './budgetReport.js'
import { monthlyTotals, wholeMonths, type MonthTotals } from './monthlyTotals.js'
import { readPaystubPayroll } from './paystubs/applied.js'
import { latestPaystub } from './paystubs/paystubs.js'
import { paidBetween } from './pay/current.js'
import { typicalMonth } from './profile/income.js'
import { pensionsOf } from './retirement/pensionStore.js'
import { savingsTransferDestination, type TransferCandidate } from './savings/contributions.js'
import {
  monthPayroll,
  payrollStreams,
  runningPayShare,
  streamKinds,
  type PayrollStream,
} from './savings/payrollMonths.js'
import { payrollNote, payrollSources, savingsRate, type SavingSource } from './savings/rate.js'
import { splitAccounts } from './savings/report.js'
import { transferCandidates } from './savings/store.js'
import type { Settings } from './settings.js'

export interface MonthRate {
  /** First day of the month. */
  start: string
  /** The month still running, so its figures are only so far. */
  current: boolean
  /** Whole percent of pay saved, or null when it cannot be known. */
  percent: number | null
  savedCents: number
  /** Take-home pay, plus the payroll deductions counted that month. */
  payCents: number
}

export interface SavingsRates {
  months: MonthRate[]
  /**
   * The rate of a usual month: the middle of the finished months with a rate,
   * so one month that moved a lump into savings does not set it. Null before
   * a month with a rate has ended. Every screen and summary quotes this one.
   */
  usualPercent: number | null
  /** The rate the owner chose to aim for, or null when they set none. */
  targetPercent: number | null
  /** What was counted, said beside the chart, naming only what was not and how to add it. */
  note: string
  /** True while the current employer has paid once, so a typical month of pay is a projection. */
  payEstimated: boolean
}

/** The middle rate of the finished months that have one (see SavingsRates.usualPercent). Pure. */
export function usualRate(months: MonthRate[]): number | null {
  const known = months
    .filter((month) => !month.current && month.percent !== null)
    .map((month) => month.percent!)
    .sort((a, b) => a - b)
  if (known.length === 0) return null
  const middle = Math.floor(known.length / 2)
  // An even count has two middles; their average is the median.
  const median = known.length % 2 ? known[middle]! : (known[middle - 1]! + known[middle]!) / 2
  return Math.round(median)
}

/** Net money moved to savings and investments in each month, never below zero. */
function savedByMonth(months: MonthTotals[], transfers: TransferCandidate[]): number[] {
  return months.map((month) => {
    const net = transfers
      .filter((tx) => tx.date >= month.start && tx.date <= month.end)
      .filter((tx) => savingsTransferDestination(tx.providerCategoryDetailed) !== null)
      .reduce((sum, tx) => sum + tx.amountCents, 0)
    // Taking out more than went in is not negative saving Leeway can stand behind.
    return Math.max(0, net)
  })
}

/**
 * Each month's rate from its pay (incomeCents: the paychecks that landed in
 * it), what moved to savings, and the payroll streams known then.
 * `typicalMonthCents` is a typical month of pay, for the month still running.
 */
export function monthRates(
  months: MonthTotals[],
  transfers: TransferCandidate[],
  payroll: PayrollStream[],
  typicalMonthCents: number | null = null,
): MonthRate[] {
  const saved = savedByMonth(months, transfers)
  const runningShare = runningPayShare(months, typicalMonthCents)
  return months.map((month, i) => {
    const { pensionCents, planCents, matchCents } = monthPayroll(payroll, month, runningShare)
    const sources: SavingSource[] = [
      {
        label: 'Transfers to savings and investments',
        monthlyCents: saved[i]!,
        beforePaycheck: false,
      },
      ...payrollSources(pensionCents, planCents, matchCents),
    ]
    const rate = savingsRate(month.incomeCents, sources)
    return {
      start: month.start,
      current: month.current,
      percent: rate?.percent ?? null,
      savedCents: rate?.savedMonthlyCents ?? saved[i]!,
      payCents: rate?.payMonthlyCents ?? Math.max(0, month.incomeCents),
    }
  })
}

/** The savings rate for each of the last `count` calendar months, oldest first. */
export async function savingsRates(
  db: Db,
  settings: Settings,
  now: Date,
  count: number,
): Promise<SavingsRates> {
  const { today } = currentPeriod(settings, now)
  // One at a time: db may be a transaction's client, which runs one query at once.
  const totals = wholeMonths(await monthlyTotals(db, settings, now, count))
  const accounts = await listAccounts(db, false)
  const transfers = await transferCandidates(
    db,
    splitAccounts(accounts).everydayIds,
    settings.currency,
    today,
  )
  const pensions = await pensionsOf(db, accounts)
  const { pay, monthly, currentPay } = await typicalMonth(db, settings, today)
  const paystub = await latestPaystub(db)
  const { matchMonthlyCents, stalePlan } = await readPaystubPayroll(db, today)
  const payroll = payrollStreams(pensions, pay.cadence, paystub, today, matchMonthlyCents)
  // Pay is paychecks alone, not every deposit filed as income.
  const months = totals.map((month) => ({
    ...month,
    incomeCents: paidBetween(currentPay, month.start, month.end),
  }))
  const rates = monthRates(months, transfers, payroll, monthly.incomeCents)
  return {
    months: rates,
    usualPercent: usualRate(rates),
    targetPercent: settings.savingsPlan.savingsRateTargetPercent,
    note: payrollNote({ ...streamKinds(payroll), stalePlan }),
    payEstimated: monthly.incomeEstimated,
  }
}
