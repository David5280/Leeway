// The payday playbook, read fresh: the pay period that just closed, what was
// left over and what to do with it, and the plan for the new paycheck. One
// read for the Payday screen and for an assistant explaining it.
// Suggestions only: nothing here moves money.

import type { Db } from '../../db/pool.js'
import { daysBetween, type IsoDate } from '../../lib/dates.js'
import { cadenceOf } from '../../lib/periods.js'
import type { SetAside } from '../budget.js'
import { listEveryBill } from '../bills.js'
import { readBillsFromCash } from '../cardBills.js'
import { budgetCategories, setAsides } from '../budgetReport.js'
import { budgetSummaryWithRoom } from '../budgetRoom.js'
import type { CashFlow } from '../cashFlow.js'
import { listCategories } from '../categories.js'
import { categoryTotals } from '../categoryTotals.js'
import { readCurrentPay } from '../pay/source.js'
import { planChoice } from '../savings/planSettings.js'
import { periodConfig, type Settings } from '../settings.js'
import { readAhead, type PaycheckAhead } from './ahead.js'
import { closeOut, closeOutPlan, type CloseOut } from './closeOut.js'
import type { Spendable } from '../spendable.js'
import { readSuggestionFacts } from './facts.js'
import { paycheckJobs, type PaycheckJob } from './jobs.js'
import { cardShares, type CardShare } from './cardShares.js'
import { alreadySent, sentInAll } from './alreadySent.js'
import { readCarriedCash } from './carried.js'
import { readKept, readKeptSplit } from './keptPlans.js'
import { overtakenByStatement } from './newStatements.js'
import { readPaySchedule } from './payPeriod.js'
import { planPaycheck, type PaycheckPlan, type PlanFacts } from './plan.js'
import { trackSplit, type TrackedSplit } from './progress.js'
import { spendingMoneyOf } from './planSpending.js'
import { planSpentByWindow, readProgressFacts } from './progressFacts.js'
import { SPLIT_VERSION, splitPaycheck } from './split.js'
import { splitDebts } from './splitDebts.js'
import { readSplitFacts, splitBills, type SplitPeriod } from './splitFacts.js'
import { suggestLeftover, type Suggestion } from './suggestions.js'
import { toSavings, type ToSavings } from './toSavings.js'
import { closedPayPeriod, type ClosedPeriod } from './window.js'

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
  /** Why each card gets its amount (cardShares.ts); empty without a split or a card owed. */
  cards: CardShare[]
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
 * The close-out of the period that just closed: against the paycheck plan
 * kept for it, spending counted as it was while the plan ran; or, before one
 * was kept, against the budgets, read as the budget reads them, so one that
 * rolls over is known.
 */
async function readCloseOut(
  db: Db,
  settings: Settings,
  period: ClosedPeriod,
  today: IsoDate,
): Promise<CloseOut> {
  const pay = await readCurrentPay(db, settings, today)
  const kept = await readKeptSplit(db, pay, period.start, null)
  if (kept) {
    const bills = await listEveryBill(db, today)
    const { spent } = await planSpentByWindow(db, settings, kept, bills, [period])
    const categories = new Map((await listCategories(db)).map((one) => [one.id, one]))
    return closeOutPlan(spendingMoneyOf(kept), spent[0]!, categories, period)
  }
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
  const bills = await readBillsFromCash(db, await listEveryBill(db, today))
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

/**
 * The cash carried into the pay period (carried.ts): as a split kept for it
 * first planned it, so planning again later in the period never counts the
 * paycheck's own spending as carried; else as checking holds it now, with what
 * was already sent from it to cards and savings (alreadySent.ts) put back.
 */
async function carriedFor(
  db: Db,
  settings: Settings,
  today: IsoDate,
  plan: Pick<PaycheckPlan, 'periodStart' | 'nextPayday'>,
): Promise<number> {
  const earlier = (await readKept(db, plan.periodStart))?.split
  if (earlier?.version === SPLIT_VERSION) return earlier.carriedCents
  const held = await readCarriedCash(db, settings, today, plan.periodStart)
  return held + sentInAll(await alreadySent(db, settings, plan, today))
}

/**
 * The pay period's split: the one kept for it while it stands (keptPlans.ts)
 * and no new card statement has overtaken it, or else worked out now, with what the banks show was done toward each line.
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
  const standing = await readKeptSplit(db, pay, plan.periodStart, choice, splitBills(plan.lines))
  const kept =
    standing && !(await overtakenByStatement(db, standing, plan, today)) ? standing : null
  const carriedCents = kept ? 0 : await carriedFor(db, settings, today, plan)
  const facts = kept ? null : await readSplitFacts(db, settings, today, { ...period, carriedCents })
  const split = kept ?? (facts && splitPaycheck(facts))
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
  const cards = split
    ? cardShares(split, await splitDebts(db, plan.periodStart, plan.nextPayday, today))
    : []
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
    cards,
    jobs,
    toSavings: toSavings(split, jobs),
    ahead:
      pay &&
      (await readAhead(db, settings, today, pay, {
        ...facts,
        paydayEstimate: flow.paydayEstimate,
      })),
  }
}
