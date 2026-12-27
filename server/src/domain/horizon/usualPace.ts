// A usual month as the owner really lives it, from pay down to what is left:
// what the months ahead run on beside the plan, whose dates count on the
// budgets. Every part is counted once, and the parts always add up to pay.
//
// - Bills and everyday spending are the typical month's (profile/income.ts),
//   less card interest: the months ahead charge that themselves.
// - Money sent to accounts Leeway cannot see is no spending, but it is not
//   there for the cards or a goal either, for as long as it goes on
//   (sentAway.ts).
// - Costs that come once a year are in no usual month, so each gives its even
//   share, whether or not the owner has started saving for it. What the last
//   holidays cost over usual (holidays.ts) is one of them. A charge
//   Leeway knows is yearly comes out of everyday spending when it fell in the
//   usual days, so three months of them never read as three of it a year.
//   Any other cost that fell in them is in everyday spending already, and one
//   a tracked bill covers is among the bills.
// - Big purchases count at the past year's rate, not at the usual days' own
//   (bigPace.ts), so a quiet stretch never reads as a quiet year.
// - What the budget sets aside for goals reaches them on its own (ahead.ts).

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { addCadence, perMonth } from '../../lib/periods.js'
import type { DateRange } from '../categoryTotals.js'
import type { FinancialProfile } from '../profile/profile.js'
import { readUsualDays } from '../profile/income.js'
import type { StoredTransaction } from '../recurring.js'
import type { Settings } from '../settings.js'
import { readSentAway, type SentAway } from '../sentAway.js'
import { listFunds } from '../sinkingFunds/funds.js'
import { shareOf, type FundCadence } from '../sinkingFunds/math.js'
import { findFundSuggestions, yearlyCharges } from '../sinkingFunds/suggest.js'
import { usualMonth } from '../surplus.js'
import { readBigPace, type BigPace } from './bigPace.js'

/** A usual month's money by where it goes; every part but what is left is 0 or more. */
export interface UsualPace {
  payCents: number
  billsCents: number
  everydayCents: number
  sentAwayCents: number
  /** When money was last sent away, and how Leeway knows it stopped, which leaves sentAwayCents 0. */
  sentAwayLast: SentAway['last']
  yearlyCents: number
  /** The part of yearlyCents already saved for, which the budgets hold too. */
  yearlySavedCents: number
  /** Big single purchases, a month's share of the past year's; 0 with too short a history to say. */
  bigCents: number
  setAsideCents: number
  /** What is left for the cards and goals, below 0 when more goes out than comes in. */
  monthlyCents: number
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
const NO_BIG_PACE: BigPace = { monthlyCents: 0, landedCents: 0 }

/** The usual month in full; null with no pay or too little history to call one usual. */
export async function readUsualPace(
  db: Db,
  settings: Settings,
  { pay, monthly }: Pick<FinancialProfile, 'pay' | 'monthly'>,
  goalSetAsideCents: number,
  today: IsoDate,
): Promise<UsualPace | null> {
  const usual = usualMonth(monthly)
  if (!usual) return null
  const { ranges, days } = (await readUsualDays(db, pay.since, today))!
  const everyday = monthly.everydaySpendingCents!
  const yearly = await yearlyCharges(db, today)
  const landedCents = landedIn(yearly, ranges)
  const big = (await readBigPace(db, ranges, yearly, today)) ?? NO_BIG_PACE
  const { yearlyCents, yearlySavedCents } = await readYearly(
    db,
    settings,
    today,
    ranges,
    landedCents,
  )
  const sentAway = await readSentAway(db, ranges, today, settings.transfersStoppedOn)
  const parts = {
    billsCents: usual.spentCents - everyday,
    everydayCents:
      everyday - monthly.interestCents! - perMonth(landedCents + big.landedCents, days),
    sentAwayCents: perMonth(sentAway.cents, days),
    yearlyCents,
    bigCents: big.monthlyCents,
    setAsideCents: goalSetAsideCents,
  }
  const goesCents = Object.values(parts).reduce((sum, cents) => sum + cents, 0)
  return {
    ...{ payCents: usual.payCents, ...parts, yearlySavedCents, sentAwayLast: sentAway.last },
    monthlyCents: usual.payCents - goesCents,
  }
}
