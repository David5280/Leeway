// What the owner lives on in a usual month, the whole year counted: the one
// answer that the months ahead, "when could I stop working?", "when can I
// afford it?" and the money in and out chart all go by.
//
// - Bills and everyday spending are the typical month's (profile/income.ts).
// - Costs that come once a year are in no usual month, so each gives its even
//   share, whether or not the owner has started saving for it. What the last
//   holidays cost over usual (holidays.ts) is one of them. A charge
//   Leeway knows is yearly comes out of everyday spending when it fell in the
//   usual days, so three months of them never read as three of it a year.
//   Any other cost that fell in them is in everyday spending already, and one
//   a tracked bill covers is among the bills.
// - Big purchases count at the past year's rate, not at the usual days' own
//   (bigPace.ts), so a quiet stretch never reads as a quiet year.
// - Card interest is kept apart: it ends with the debt, so each reader says
//   whether it counts.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { addCadence, perMonth } from '../lib/periods.js'
import { readBigPace, type BigPace } from './bigPace.js'
import type { DateRange } from './categoryTotals.js'
import { readUsualDays, type TypicalMonth } from './profile/income.js'
import type { StoredTransaction } from './recurring.js'
import type { Settings } from './settings.js'
import { listFunds } from './sinkingFunds/funds.js'
import { shareOf, type FundCadence } from './sinkingFunds/math.js'
import { findFundSuggestions, yearlyCharges } from './sinkingFunds/suggest.js'

/** A usual month's spending by where it goes, each dollar in one part. */
export interface LivingParts {
  billsCents: number
  /** Card interest left out. */
  everydayCents: number
  yearlyCents: number
  /** Big single purchases, a month's share of the past year's; 0 with too short a history to say. */
  bigCents: number
}

export interface Living extends LivingParts {
  /** The four parts together. */
  totalCents: number
  /** Card interest a month, on top of it for as long as there is debt. */
  interestCents: number
  /** The part of yearlyCents already saved for, which the budgets hold too. */
  yearlySavedCents: number
  /** The part of bigCents bought for fun, which the owner could choose to buy less of. */
  bigFunCents: number
}

/** A cost that comes round, tracked as no bill. */
interface RoundCost {
  billId: string | null
  amountCents: number
  cadence: FundCadence
  dueDate: IsoDate
}

/** Whether a cost last landed inside the usual days, so everyday spending holds it. */
function inUsualDays({ dueDate, cadence }: RoundCost, ranges: DateRange[]): boolean {
  const last = addCadence(dueDate, cadence, -1)
  return ranges.some(({ start, end }) => start <= last && last < end)
}

/** A month's share of the costs that come round and nothing else counts. Pure. */
export function yearlyShare(costs: RoundCost[], ranges: DateRange[]): number {
  return costs
    .filter((cost) => cost.billId === null && !inUsualDays(cost, ranges))
    .reduce((sum, cost) => sum + shareOf(cost, 'month'), 0)
}

/** A month's share of the yearly costs, and how much of it is saved for. */
async function readYearly(
  db: Db,
  settings: Settings,
  today: IsoDate,
  ranges: DateRange[],
  landedCents: number,
) {
  const funds = await listFunds(db, today, 'month')
  const found = await findFundSuggestions(db, settings, today)
  const costs = [...funds.map((fund) => ({ ...fund, dueDate: fund.nextDueDate })), ...found]
  const landed = shareOf({ amountCents: landedCents, cadence: 'year' }, 'month')
  const yearlyCents = yearlyShare(costs, ranges) + landed
  const saved = funds.filter((fund) => fund.billId === null)
  const savedCents = saved.reduce((sum, fund) => sum + fund.perPeriodCents, 0)
  // One added by hand that fell in the usual days counts as everyday, not here.
  return { yearlyCents, yearlySavedCents: Math.min(savedCents, yearlyCents) }
}

/** What the charges known to be yearly came to inside the usual days, where they were counted as everyday. */
function landedIn(charges: StoredTransaction[], ranges: DateRange[]): number {
  return charges
    .filter(({ date }) => ranges.some(({ start, end }) => start <= date && date < end))
    .reduce((sum, charge) => sum + charge.amountCents, 0)
}

/** With too short a history, big purchases stay in everyday spending. */
const NO_BIG_PACE: BigPace = { monthlyCents: 0, funMonthlyCents: 0, landedCents: 0 }

/** What a usual month takes to live on; null with too little history to call one usual. */
export async function readLiving(
  db: Db,
  settings: Settings,
  { pay, monthly }: Pick<TypicalMonth, 'pay' | 'monthly'>,
  today: IsoDate,
): Promise<Living | null> {
  const usualDays = await readUsualDays(db, pay.since, today)
  if (!usualDays) return null
  const { ranges, days } = usualDays
  const everyday = monthly.everydaySpendingCents!
  const interestCents = monthly.interestCents!
  // One at a time: db may be a transaction's client, which runs one query at once.
  const charges = await yearlyCharges(db, today)
  const landedCents = landedIn(charges, ranges)
  const big = (await readBigPace(db, settings, ranges, charges, today)) ?? NO_BIG_PACE
  const yearly = await readYearly(db, settings, today, ranges, landedCents)
  const parts: LivingParts = {
    billsCents: monthly.spendingCents! - everyday,
    everydayCents: everyday - interestCents - perMonth(landedCents + big.landedCents, days),
    yearlyCents: yearly.yearlyCents,
    bigCents: big.monthlyCents,
  }
  return {
    ...parts,
    totalCents: Object.values(parts).reduce((sum, cents) => sum + cents, 0),
    interestCents,
    yearlySavedCents: yearly.yearlySavedCents,
    bigFunCents: big.funMonthlyCents,
  }
}
