// A usual month as steps down from pay to what is left (UsualMonth.tsx). Pure.

import type { Horizon } from '../outcome'
import type { Stair } from './Stairs'

export type UsualMonthData = NonNullable<NonNullable<Horizon['ahead']>['usual']>

/** One reason a usual month leaves other than the budgets would. */
export interface GapPart {
  name: string
  /** What it changes in what is left: below 0 takes from it. */
  cents: number
}

/** Under this much, a usual month and the budgets agree. */
const SAME_CENTS = 2_000

/**
 * Why a usual month leaves less or more than the budgets would, the reasons
 * always adding up to the difference; none when the two about agree. The
 * budgets hold no money moved out of sight, and no yearly cost until it is
 * saved for. What is left of the difference is how bills and spending run
 * against the budgets. Big purchases are part of that: they come out of the
 * room the budgets have in the months without one.
 */
export function gapParts(month: UsualMonthData, plannedCents: number): GapPart[] {
  const gapCents = month.monthlyCents - plannedCents
  if (Math.abs(gapCents) < SAME_CENTS) return []
  const moved = -month.sentAwayCents
  const yearly = month.yearlySavedCents - month.yearlyCents
  const spending = gapCents - moved - yearly
  return [
    { name: 'Moved to other accounts', cents: moved },
    { name: 'Yearly costs with nothing saved', cents: yearly },
    { name: `Bills and spending ${spending < 0 ? 'over' : 'under'} your budgets`, cents: spending },
  ].filter((part) => part.cents !== 0)
}

type Part = Omit<Stair, 'from' | 'to'>

/** Where the money goes, bills first; a part that holds nothing is left out. */
const partsOf = (month: UsualMonthData): Part[] =>
  [
    { name: 'Bills', tone: 'bills' as const, cents: month.billsCents },
    { name: 'Everyday spending', tone: 'everyday' as const, cents: month.everydayCents },
    {
      name: 'Moved to other accounts',
      tone: 'other' as const,
      cents: month.sentAwayCents,
      about: 'Sent from checking to an account that isn’t in Leeway.',
    },
    {
      name: 'Yearly costs',
      tone: 'bills' as const,
      cents: month.yearlyCents,
      about: 'A month’s share of what comes once a year, like the holidays.',
    },
    {
      name: 'Big purchases',
      tone: 'everyday' as const,
      cents: month.bigCents,
      about: 'Anything of $200 or more that is no bill, averaged over the past year.',
    },
    {
      name: '0% payment plans',
      tone: 'owe' as const,
      cents: month.onPlansCents,
      about: 'What your cards ask for each month until these are paid off.',
    },
    { name: 'Set aside for goals', tone: 'goal' as const, cents: month.setAsideCents },
  ].filter((part) => part.cents > 0)

/**
 * Pay in full, each part taking its piece off the end of what the one before
 * left, then what is left. A month that costs more than it brings in runs
 * past zero, and what it lacks is drawn where pay would have to reach.
 */
export function monthSteps(month: UsualMonthData): Stair[] {
  const parts = partsOf(month)
  const goesCents = parts.reduce((sum, part) => sum + part.cents, 0)
  const most = Math.max(month.payCents, goesCents)
  const short = Math.max(0, goesCents - month.payCents)
  let left = most
  const steps = parts.map((part) => {
    const to = left / most
    left -= part.cents
    return { ...part, from: left / most, to }
  })
  const pay: Stair = {
    ...{ name: 'Pay', tone: 'save', cents: month.payCents },
    ...{ from: short / most, to: 1 },
  }
  const last: Pick<Stair, 'name' | 'tone' | 'cents' | 'to'> =
    short > 0
      ? { name: 'Short', tone: 'owe', cents: short, to: short / most }
      : { name: 'Left', tone: 'save', cents: month.monthlyCents, to: left / most }
  return [pay, ...steps, { ...last, from: 0, endsAt: true }]
}
