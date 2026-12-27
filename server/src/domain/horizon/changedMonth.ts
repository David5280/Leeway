// What the months ahead look like when every month changes: more of it free,
// more or less of it lived on. Money freed goes where the plan sends any
// spare dollar, to the debts and goals first and to savings after, and what
// is lived on is what savings have to cover later. The server and the web app
// both work it out here, so every page and answer agrees. Pure.

import type { RetirementInput } from '../retirement/plan.js'
import { LAST_STOP_AGE, stopYears, type FreeLater, type StopYear } from '../retirement/stopping.js'
import { lookAhead, lookAtUsual, type Ahead, type AheadChoice, type AheadFacts } from './ahead.js'
import { freeAsLived } from './later.js'

/** How a month would differ from now. */
export interface MonthChange {
  /** More that is free each month, for the cards and goals and then savings. */
  freedCents: number
  /** Less that is lived on; below 0 when it is more. */
  lessCents: number
}

/** What the months ahead are worked out from; usual is null while no usual month is known. */
export interface MonthsAhead {
  facts: AheadFacts
  choice: AheadChoice
  usual: { monthlyCents: number } | null
}

const planWith = ({ facts, choice }: MonthsAhead, freedCents: number): Ahead =>
  lookAhead({ ...facts, monthlyCents: facts.monthlyCents + freedCents }, choice)

/** The months ahead with this much more free each month: at the usual pace where it is known, else on the plan. */
export function monthsWith(ahead: MonthsAhead, freedCents: number): Ahead | null {
  const { facts, choice, usual } = ahead
  if (!usual) return planWith(ahead, freedCents)
  return lookAtUsual(facts, usual.monthlyCents + freedCents, choice)
}

/** The money that joins the savings once the list is done, with this much more free each month. */
function savedWith(ahead: MonthsAhead, freedCents: number): FreeLater[] {
  const { facts, usual } = ahead
  return freeAsLived({
    facts: { ...facts, monthlyCents: facts.monthlyCents + freedCents },
    plan: planWith(ahead, freedCents),
    usual: usual && {
      monthlyCents: usual.monthlyCents + freedCents,
      plan: monthsWith(ahead, freedCents),
    },
  })
}

/** The same facts for someone spending this much less a month. An income the owner chose stays as they chose it. */
export const livingOnLess = (facts: RetirementInput, lessCents: number): RetirementInput => ({
  ...facts,
  usualMonthlySpendingCents:
    facts.usualMonthlySpendingCents && facts.usualMonthlySpendingCents - lessCents,
})

/** Every age the owner could stop at when each month changes this way; with no plan, what is freed is saved from today. */
export function stopYearsIf(
  retirement: RetirementInput,
  ahead: MonthsAhead | null,
  { freedCents, lessCents }: MonthChange,
): StopYear[] {
  const goingIn = ahead
    ? { extraMonthlyCents: 0, free: savedWith(ahead, freedCents) }
    : { extraMonthlyCents: freedCents, free: [] }
  return stopYears(livingOnLess(retirement, lessCents), goingIn, LAST_STOP_AGE)
}
