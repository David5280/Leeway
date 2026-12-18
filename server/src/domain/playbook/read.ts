// The payday playbook, read fresh: the pay period that just closed, what was
// left over and what to do with it, and the plan for the new paycheck. One
// read for the Payday screen and for an assistant explaining it.
// Suggestions only: nothing here moves money.

import type { Db } from '../../db/pool.js'
import { daysBetween, type IsoDate } from '../../lib/dates.js'
import { cadenceOf } from '../../lib/periods.js'
import type { SetAside } from '../budget.js'
import { listBills } from '../bills.js'
import { readBillsFromCash } from '../cardBills.js'
import { budgetCategories, setAsides } from '../budgetReport.js'
import { budgetSummaryWithRoom } from '../budgetRoom.js'
import type { CashFlow } from '../cashFlow.js'
import { categoryTotals } from '../categoryTotals.js'
import { paydayFrom } from '../pay/payday.js'
import type { PaycheckPeriod } from '../pay/period.js'
import type { GivenPayday } from '../pay/periodPayday.js'
import { readCurrentPay } from '../pay/source.js'
import { planChoice } from '../savings/planSettings.js'
import { periodConfig, type Settings } from '../settings.js'
import { readAhead, type PaycheckAhead } from './ahead.js'
import { closeOut, type CloseOut } from './closeOut.js'
import type { Spendable } from '../spendable.js'
import { readSuggestionFacts } from './facts.js'
import { paycheckJobs, type PaycheckJob } from './jobs.js'
import { readCarriedCash } from './carried.js'
import { readKept, readKeptSplit } from './keptPlans.js'
import { planPaycheck, type PaycheckPlan, type PlanFacts } from './plan.js'
import { trackSplit, type TrackedSplit } from './progress.js'
import { readProgressFacts } from './progressFacts.js'
import { SPLIT_VERSION, splitPaycheck } from './split.js'
import { readSplitFacts, splitBills, type SplitPeriod } from './splitFacts.js'
import { suggestLeftover, type Suggestion } from './suggestions.js'
import { toSavings, type ToSavings } from './toSavings.js'
import { closedPayPeriod, givenPayday, payScheduleOf, type ClosedPeriod } from './window.js'

/** Days after a payday that the playbook greets its paycheck as new. */
export const JUST_PAID_DAYS = 3

export interface Playbook {
  today: IsoDate
  /** The latest payday, on or before today; null while no pay schedule is known. */
  lastPayday: IsoDate | null
  /** A payday in the last JUST_PAID_DAYS days: a new paycheck has just landed. */
  justPaid: boolean
  nextPayday: IsoDate
  /** The days until payday the split's money is spread over (the cash flow's daysToSpend). */
  daysToSpend: number
  paydaySource: CashFlow['paydaySource']
  paydayEstimate: boolean
  /** The pay period that just closed; null while no pay schedule is known. */
  closeOut: CloseOut | null
  /** What to do with the leftover, in order; empty when nothing was left. */
  suggestions: Suggestion[]
  plan: PaycheckPlan
  /**
   * Every dollar of the new paycheck given a job (split.ts), as kept when the
   * pay period began (keptPlans.ts), with how far each line has got
   * (progress.ts); null without a pay schedule, a usual paycheck or enough
   * spending history to plan from.
   */
  split: TrackedSplit | null
  /** The split, or the plan without one, gathered into four jobs (jobs.ts). */
  jobs: PaycheckJob[]
  /** What the paycheck moves into savings, from its saving job, and why when it is $0 (toSavings.ts). */
  toSavings: ToSavings
  /**
   * The next paycheck's plan, worked out early in the last days before it
   * lands (ahead.ts); null any other day.
   */
  ahead: PaycheckAhead | null
}

/**
 * The close-out of the period that just closed, from what was spent in it,
 * its categories read as the budget reads them, so one that rolls over is known.
 */
async function readCloseOut(
  db: Db,
  settings: Settings,
  period: ClosedPeriod,
  today: IsoDate,
): Promise<CloseOut> {
  const categories = await budgetCategories(db, settings, period.start, today)
  const totals = await categoryTotals(db, period.start, period.end, settings.includePending)
  return closeOut(categories, totals, period)
}

/**
 * What the new paycheck's plan is made from: every bill due from the latest
 * payday to the next, and what can be spent now, the figure get_cash_flow's
 * spendable leads with (spendable.ts). Without a pay schedule the period
 * starts today.
 */
async function readPlanFacts(
  db: Db,
  settings: Settings,
  today: IsoDate,
  flow: CashFlow,
  spendable: Pick<Spendable, 'leadCents' | 'perDayCents'>,
  period: ClosedPeriod | null,
  held: SetAside[],
): Promise<PlanFacts> {
  // A bill charged to a card is in the card's minimum, so it is not a line of its own.
  const bills = await readBillsFromCash(db, await listBills(db, today))
  return {
    paycheckCents: flow.expectedPayCents,
    periodStart: period?.end ?? today,
    nextPayday: flow.nextPayday,
    today,
    bills,
    setAsides: held,
    periodCadence: cadenceOf(periodConfig(settings)),
    payCadence: period?.cadence ?? null,
    safeToSpendCents: spendable.leadCents,
    safePerDayCents: spendable.perDayCents,
  }
}

/** A pay schedule as the history and the closed period read it. */
export interface PaySchedule {
  schedule: PaycheckPeriod
  given: GivenPayday | null
  /** The days the main job's paychecks landed, oldest first (landedOn); none for pay the owner entered alone. */
  landed: IsoDate[]
}

/** The schedule paydays fall on, and the payday the owner gave on it; null while no pay is known. */
export async function readPaySchedule(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<PaySchedule | null> {
  const pay = await readCurrentPay(db, settings, today)
  const { override } = settings.pay
  const schedule = payScheduleOf(
    periodConfig(settings),
    paydayFrom(pay, settings, today),
    pay,
    override,
  )
  const landed = pay.employer?.projection.paydays ?? []
  return schedule && { schedule, given: givenPayday(schedule, override), landed }
}

/**
 * The pay period that closed on the latest payday, which also starts the new
 * paycheck's period; null while no pay schedule is known.
 */
export async function readPayPeriod(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<ClosedPeriod | null> {
  const pay = await readPaySchedule(db, settings, today)
  return pay && closedPayPeriod(pay.schedule, today, pay.given)
}

/**
 * The cash carried into the pay period (carried.ts): as a split kept for it
 * first planned it, so planning again later in the period never counts the
 * paycheck's own spending as carried; else as checking holds it now.
 */
async function carriedFor(
  db: Db,
  settings: Settings,
  today: IsoDate,
  periodStart: IsoDate,
): Promise<number> {
  const earlier = (await readKept(db, periodStart))?.split
  if (earlier?.version === SPLIT_VERSION) return earlier.carriedCents
  return readCarriedCash(db, settings, today, periodStart)
}

/**
 * The pay period's split: the one kept for it while it stands (keptPlans.ts),
 * or else worked out now, with what the banks show was done toward each line.
 */
async function readSplit(
  db: Db,
  settings: Settings,
  today: IsoDate,
  period: SplitPeriod,
): Promise<TrackedSplit | null> {
  const { plan } = period
  const choice = planChoice(settings.savingsPlan)
  const pay = await readCurrentPay(db, settings, today)
  const kept = await readKeptSplit(db, pay, plan.periodStart, choice, splitBills(plan.lines))
  const carriedCents = kept ? 0 : await carriedFor(db, settings, today, plan.periodStart)
  const facts = kept ? null : await readSplitFacts(db, settings, today, { ...period, carriedCents })
  const split = kept ?? (facts && { ...splitPaycheck(facts), plannedOn: today })
  if (!split) return null
  const window = { start: plan.periodStart, end: plan.nextPayday }
  const progress = await readProgressFacts(db, settings, split, window, today)
  return trackSplit(split, plan, progress)
}

/** The playbook as of today. */
export async function readPlaybook(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<Playbook> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const pay = await readPaySchedule(db, settings, today)
  const period = pay && closedPayPeriod(pay.schedule, today, pay.given)
  const closed = period ? await readCloseOut(db, settings, period, today) : null
  // The same read get_cash_flow makes, so the plan quotes the figure it leads with.
  const { budget, cashFlow: flow } = await budgetSummaryWithRoom(db, settings, now)
  // Always there for the current period; safe to spend alone only if it ever is not.
  const spendable = budget.spendable ?? { leadCents: flow.safeCents, perDayCents: flow.perDayCents }
  const lastPayday = period?.end ?? null
  const held = await setAsides(db, settings, today)
  const facts = await readPlanFacts(db, settings, today, flow, spendable, period, held)
  const plan = planPaycheck(facts)
  const split = period
    ? await readSplit(db, settings, today, {
        plan,
        setAsides: held,
        periodCadence: cadenceOf(periodConfig(settings)),
        payCadence: period.cadence,
      })
    : null
  // A split plans what was left with the paycheck, so the leftover needs
  // ideas of its own only without one; and only when something was left.
  const suggestions =
    period && closed && !split && closed.leftoverCents > 0
      ? suggestLeftover(
          closed.leftoverCents,
          await readSuggestionFacts(db, settings, today, now, period.cadence),
        )
      : []
  const jobs = paycheckJobs(split, plan)
  return {
    today,
    lastPayday,
    justPaid: lastPayday !== null && daysBetween(lastPayday, today) < JUST_PAID_DAYS,
    nextPayday: flow.nextPayday,
    daysToSpend: flow.daysToSpend,
    paydaySource: flow.paydaySource,
    paydayEstimate: flow.paydayEstimate,
    closeOut: closed,
    suggestions,
    plan,
    split,
    jobs,
    toSavings: toSavings(split, jobs),
    ahead:
      pay &&
      (await readAhead(db, settings, today, pay, {
        ...facts,
        paydayEstimate: flow.paydayEstimate,
        // Safe to spend now is what checking holds on payday if the plan holds.
        carriedCents: flow.safeCents,
      })),
  }
}
