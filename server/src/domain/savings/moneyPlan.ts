// The money plan side by side: for each card plan, what this paycheck would
// send to cards and the cushion, what would be safe to spend today, and how
// the cards play out over the months ahead (planOutlook.ts). One read for the
// Settings page and for an assistant weighing the plans. It only compares;
// choosing a plan is update_settings.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { cadenceOf, convertCadence } from '../../lib/periods.js'
import { listAccounts } from '../accounts.js'
import { listBills } from '../bills.js'
import { setAsides } from '../budgetReport.js'
import { budgetSummaryWithRoom } from '../budgetRoom.js'
import { cashLeft, getCashFlow, type CashFlow } from '../cashFlow.js'
import { movesToday } from '../horizon/moves.js'
import { shareOut } from '../horizon/share.js'
import { besidePlans, onPlans } from '../paymentPlans/ahead.js'
import { startingMinimums } from '../payoff.js'
import { debtsAfter } from '../playbook/debtsAfter.js'
import { planHolds } from '../playbook/planHold.js'
import { trackSplit, type ProgressFacts, type TrackedLine } from '../playbook/progress.js'
import { readProgressFacts } from '../playbook/progressFacts.js'
import { readPayPeriod } from '../playbook/payPeriod.js'
import { readPlaybook } from '../playbook/read.js'
import {
  splitPaycheck,
  type PaycheckSplit,
  type SplitDebt,
  type SplitFacts,
} from '../playbook/split.js'
import { readSplitFacts } from '../playbook/splitFacts.js'
import { steadyPaycheck } from '../playbook/steady.js'
import { beyondMinimums, type FreeMoney } from '../retirement/freeMoney.js'
import { readEndings } from '../retirement/readEndings.js'
import { periodConfig, type Settings } from '../settings.js'
import { cardOutlooks, inOutlook, payoffDebts, type CardOutlook } from './planOutlook.js'
import { CARD_PLANS, planChoice, type CardPlan, type PlanChoice } from './planSettings.js'
import { sentToday, type CardPlanSplits } from './sentToday.js'
import { readMonthShape, type MonthShape } from './monthShape.js'

/** One card plan, as it would stand if the owner chose it. */
export interface PlanOption {
  cardPlan: CardPlan
  /** This paycheck's lines for cards, minimums included. */
  toCardsCents: number
  /** This paycheck's line for the emergency fund. */
  toCushionCents: number
  /** This paycheck's bills, and what it keeps for a later one's. */
  toBillsCents: number
  /** Its spending money: essentials and fun money. */
  toSpendingCents: number
  /** What is left of the cards' latest statements once this paycheck has sent all it still can under this plan. */
  statementsLeftCents: number
  /** Safe to spend today under this plan (get_cash_flow's safeCents). */
  safeCents: number
  /** What can be spent now under it: the lesser of that and the budget's room, as the dashboard leads. */
  leadCents: number
  outlook: CardOutlook
}

/** How the owner's debt free date stands under their own plan (debtFreeBy.ts). */
export interface DebtFreeGoal {
  /** The date set, its month what counts. */
  by: IsoDate
  /** Whether the owner's plan pays every card off in that month or sooner. */
  onTrack: boolean
  /** How much less fun money this paycheck gets for it: 0 when the cards already get enough. */
  fromFunCents: number
}

export interface MoneyPlan {
  /** The owner's plan choices now. */
  choice: PlanChoice
  /** Null without a debt free date. */
  debtFreeGoal: DebtFreeGoal | null
  paycheckCents: number
  /** Cash already in checking when the paycheck landed, planned along with it. */
  carriedCents: number
  /** Minimums first, then pay in full, then split with savings. */
  options: PlanOption[]
}

/** The kinds of line that take the money free after bills, essentials, fun money and set-asides. */
const FREE_KINDS = new Set(['debt', 'emergency_fund', 'goal', 'savings'])

const sumOf = (split: PaycheckSplit, kinds: Set<string>) =>
  split.lines
    .filter((line) => kinds.has(line.kind))
    .reduce((sum, line) => sum + line.amountCents, 0)

/**
 * What the plan outlook pays from: the free lines, less any debt it leaves to
 * its own schedule. Money that clears a statement still free of interest
 * counts, as it is free again in the months after. Pure.
 */
export const outlookFree = (split: Pick<PaycheckSplit, 'lines'>, debts: SplitDebt[]): number => {
  const outlook = new Set(
    debts.filter((debt) => inOutlook(debt) || debt.startsCharging).map((debt) => debt.accountId),
  )
  return split.lines
    .filter((line) => FREE_KINDS.has(line.kind))
    .filter((line) => line.kind !== 'debt' || (line.accountId && outlook.has(line.accountId)))
    .reduce((sum, line) => sum + line.amountCents, 0)
}

/** What the owner's own plan has yet to send to cards and savings from this paycheck. */
const freeLeft = (lines: TrackedLine[]) =>
  lines
    .filter((line) => FREE_KINDS.has(line.kind))
    .reduce((sum, line) => sum + Math.max(0, line.amountCents - line.doneCents), 0)

/**
 * What a split leaves unpaid of the cards' latest statements. A statement
 * balance already has this period's payments taken off, so the split's card
 * lines count toward it only as far as the paycheck still has money to send. Pure.
 */
export function statementsLeft(
  split: Pick<PaycheckSplit, 'lines'>,
  debts: Pick<SplitDebt, 'accountId' | 'statementCents'>[],
  freeLeftCents: number,
): number {
  const lineFor = (accountId: string) =>
    split.lines.find((line) => line.kind === 'debt' && line.accountId === accountId)
  const statements = debts.reduce((sum, debt) => sum + debt.statementCents, 0)
  const planned = debts.reduce(
    (sum, debt) => sum + Math.min(debt.statementCents, lineFor(debt.accountId)?.amountCents ?? 0),
    0,
  )
  return statements - Math.min(planned, freeLeftCents)
}

/** What safe to spend would hold back for a split, as worked out today. */
function heldFor(split: PaycheckSplit, shared: Pick<Shared, 'period' | 'progress' | 'flow'>) {
  const tracked = trackSplit(split, shared.period, shared.progress)
  return planHolds(tracked.lines, shared.flow.billsDue).reduce((sum, h) => sum + h.amountCents, 0)
}

/** What every plan is weighed with. */
interface Shared {
  progress: ProgressFacts
  period: { periodStart: IsoDate; nextPayday: IsoDate }
  flow: CashFlow
  /** The spending room what can be spent is held to (spendable.ts): the paycheck plan's, or the budget's; null with neither. */
  roomCents: number | null
  outlooks: CardOutlook[]
  /** What the owner's own plan, worked out today, would hold back. */
  chosenHeldCents: number
  debts: Pick<SplitDebt, 'accountId' | 'statementCents'>[]
  /** What the owner's own plan has yet to send to cards and savings from this paycheck. */
  freeLeftCents: number
}

/**
 * What one card plan's split would do, given what every plan shares. Safe to
 * spend starts from what the dashboard holds back now (the split kept for
 * this pay period), moved by how much more or less this plan would hold than
 * the owner's own, so the owner's plan reads exactly as the dashboard does. Pure.
 */
export function planOption(split: PaycheckSplit, shared: Shared): PlanOption {
  const { cardPlan } = split
  const { flow } = shared
  const held = Math.max(0, flow.planHeldCents + heldFor(split, shared) - shared.chosenHeldCents)
  const safeCents = flow.cashKnown ? Math.max(0, cashLeft({ ...flow, planHeldCents: held })) : 0
  const { roomCents } = shared
  return {
    cardPlan,
    toCardsCents: sumOf(split, new Set(['debt'])),
    toCushionCents: sumOf(split, new Set(['emergency_fund'])),
    toBillsCents: sumOf(split, new Set(['bill', 'next_bills'])),
    toSpendingCents: sumOf(split, new Set(['essentials', 'fun'])),
    statementsLeftCents: statementsLeft(split, shared.debts, shared.freeLeftCents),
    safeCents,
    leadCents: roomCents === null ? safeCents : Math.min(roomCents, safeCents),
    outlook: outlookOf(shared.outlooks, cardPlan),
  }
}

/** Fun money in a split: what the paycheck gives it. */
const funOf = (split: PaycheckSplit) => sumOf(split, new Set(['fun']))

/**
 * How the debt free date stands: on track when the owner's plan clears the
 * cards in its month or sooner, and what it takes from this paycheck's fun
 * money. Null without a date. Pure.
 */
export function debtFreeGoal(
  facts: SplitFacts,
  current: PaycheckSplit,
  chosen: CardOutlook,
): DebtFreeGoal | null {
  const by = facts.debtFreeBy
  if (by === null) return null
  const without = splitPaycheck({ ...facts, debtFreeReserveCents: 0 })
  const cleared = chosen.debtFreeDate
  return {
    by,
    onTrack: cleared !== null && cleared.slice(0, 7) <= by.slice(0, 7),
    fromFunCents: funOf(without) - funOf(current),
  }
}

/** What every plan is worked out from, read once; null without a pay schedule, a usual paycheck or enough to plan from. */
export async function readPlanBasis(db: Db, settings: Settings, today: IsoDate, now: Date) {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const period = await readPayPeriod(db, settings, today)
  if (!period) return null
  const { plan, split: shown } = await readPlaybook(db, settings, today, now)
  const held = await setAsides(db, settings, today)
  // Every plan starts from the money the paycheck plan shows: its paycheck
  // and the cash it carried in, so the owner's own plan reads as it does.
  const facts = await readSplitFacts(db, settings, today, {
    plan: shown ? { ...plan, paycheckCents: shown.paycheckCents } : plan,
    carriedCents: shown?.carriedCents ?? 0,
    setAsides: held,
    periodCadence: cadenceOf(periodConfig(settings)),
    payCadence: period.cadence,
  })
  if (!facts) return null
  const choice = planChoice(settings.savingsPlan)
  const current = shown ?? splitPaycheck({ ...facts, ...choice })
  const bills = await listBills(db, today)
  const steady = steadyPaycheck(facts, {
    bills,
    payCadence: period.cadence,
    today,
  })
  // What an ordinary month leaves for cards, goals and savings, whichever bills this paycheck pays.
  const lived: FreeMoney = {
    monthlyCents: convertCadence(outlookFree(steady, facts.debts), period.cadence, 'month'),
    // Their payments are lines of the plan until they end, then free as well.
    endings: await readEndings(db, bills, today),
    ...(await readMonthShape(db, settings, today, period.cadence)),
  }
  const plans = onPlans(await listAccounts(db, false))
  const free = besidePlans(lived, plans)
  const splits = Object.fromEntries(
    CARD_PLANS.map((cardPlan) => [
      cardPlan,
      cardPlan === choice.cardPlan ? current : splitPaycheck({ ...facts, cardPlan }),
    ]),
  ) as CardPlanSplits
  const flow = await getCashFlow(db, settings, today)
  const { debts } = facts
  const { cardPlan } = choice
  const moves = movesToday({
    today,
    lines: shown?.lines ?? [],
    debts,
    cardPlan,
    saving: facts,
    flow,
  })
  const share = shareOut(moves, { toCardsCents: null, splurgeCents: 0 })
  const cushionShortCents = facts.emergency.starterShortCents
  const sent = sentToday({ cardPlan, share }, splits, cushionShortCents)
  const outlooks = cardOutlooks({
    debts,
    free,
    cushionShortCents,
    cushionSharePercent: choice.cushionSharePercent,
    payoffOrder: choice.payoffOrder,
    sent,
    today,
  })
  return {
    ...{ plan, facts, choice, shown, current, steady, splits },
    ...{ flow, moves, share, outlooks, free, plans },
  }
}

/** What readPlanBasis gives when there is enough to plan from. */
export type PlanBasis = NonNullable<Awaited<ReturnType<typeof readPlanBasis>>>

/** The money plan as of today; null without a pay schedule, a usual paycheck or enough to plan from. */
export async function readMoneyPlan(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<MoneyPlan | null> {
  const basis = await readPlanBasis(db, settings, today, now)
  if (!basis) return null
  const { plan, facts, choice, current, splits, outlooks } = basis
  const window = { start: plan.periodStart, end: plan.nextPayday }
  // Every plan shares the bills and fun money categories, so one read serves all three.
  const progress = await readProgressFacts(db, settings, current, window, today)
  const { budget, cashFlow: flow } = await budgetSummaryWithRoom(db, settings, now)
  const weighed = { progress, period: plan, flow }
  const shared = {
    ...weighed,
    roomCents: budget.spendable?.planLeftCents ?? budget.spendable?.budgetLeftCents ?? null,
    outlooks,
    chosenHeldCents: heldFor(current, weighed),
    debts: facts.debts,
    freeLeftCents: freeLeft(trackSplit(current, plan, progress).lines),
  }
  return {
    choice,
    debtFreeGoal: debtFreeGoal(facts, current, outlookOf(outlooks, choice.cardPlan)),
    paycheckCents: facts.paycheckCents,
    carriedCents: facts.carriedCents,
    options: CARD_PLANS.map((cardPlan) => planOption(splits[cardPlan], shared)),
  }
}

/** The owner's own card plan out of the three outlooks (cardOutlooks gives all three). Pure. */
export const outlookOf = (outlooks: CardOutlook[], cardPlan: CardPlan): CardOutlook =>
  outlooks.find((outlook) => outlook.cardPlan === cardPlan)!

/** When the owner's own card plan clears the cards: the one debt-free date every screen gives. */
export interface YourPlan extends CardOutlook, MonthShape {
  /** What it pays a month beyond the minimums, the extra a payoff plan at the same pace takes. */
  extraCents: number
  /** The minimums on the debts worth paying down early. */
  minimumsCents: number
  /** What is still owed once it has sent the cards today's money: where a payoff plan starts too. */
  debtsLeft: SplitDebt[]
  /** The loans that end, each payment then joining what it pays. */
  endings: FreeMoney['endings']
}

/** The owner's own card plan as of today; null without a pay schedule, a usual paycheck or enough to plan from. */
export async function readYourPlan(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<YourPlan | null> {
  const basis = await readPlanBasis(db, settings, today, now)
  if (!basis) return null
  const { facts, choice, outlooks, share, free } = basis
  const outlook = outlookOf(outlooks, choice.cardPlan)
  const debtsLeft = debtsAfter(facts.debts, share.toCardsCents, choice.payoffOrder)
  const minimumsCents = startingMinimums(payoffDebts(debtsLeft))
  // A yearly cost next month takes from that month alone, never from the pace.
  const extraIn = (money: FreeMoney) => beyondMinimums(money, minimumsCents)(1)
  const costCents = Math.round(
    (extraIn({ ...free, costs: [] }) - extraIn(free)) / (free.firstMonth ?? 1),
  )
  const extraCents = Math.max(0, outlook.firstMonthCents - minimumsCents) + costCents
  const { endings, costs, firstMonth } = free
  return { ...outlook, extraCents, minimumsCents, debtsLeft, endings, costs, firstMonth }
}
