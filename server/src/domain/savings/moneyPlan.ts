// The money plan side by side: for each card plan, what this paycheck would
// send to cards and the cushion, what would be safe to spend today, and how
// the cards play out over the months ahead (planOutlook.ts). One read for the
// Settings page and for an assistant weighing the plans. It only compares;
// choosing a plan is update_settings.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { cadenceOf, convertCadence } from '../../lib/periods.js'
import { setAsides } from '../budgetReport.js'
import { budgetSummaryWithRoom } from '../budgetRoom.js'
import type { CashFlow } from '../cashFlow.js'
import { planHolds } from '../playbook/planHold.js'
import { trackSplit, type ProgressFacts } from '../playbook/progress.js'
import { readProgressFacts } from '../playbook/progressFacts.js'
import { readPayPeriod, readPlaybook } from '../playbook/read.js'
import { splitPaycheck, type PaycheckSplit, type SplitFacts } from '../playbook/split.js'
import { readSplitFacts } from '../playbook/splitFacts.js'
import { periodConfig, type Settings } from '../settings.js'
import { cardOutlooks, type CardOutlook } from './planOutlook.js'
import { planChoice, type CardPlan, type PlanChoice } from './planSettings.js'

/** One card plan, as it would stand if the owner chose it. */
export interface PlanOption {
  cardPlan: CardPlan
  /** This paycheck's lines for cards, minimums included. */
  toCardsCents: number
  /** This paycheck's line for the emergency fund. */
  toCushionCents: number
  /** Safe to spend today under this plan (get_cash_flow's safeCents). */
  safeCents: number
  /** What can be spent now under it: the lesser of that and the budget's room, as the dashboard leads. */
  leadCents: number
  outlook: CardOutlook
}

export interface MoneyPlan {
  /** The owner's plan choices now. */
  choice: PlanChoice
  paycheckCents: number
  /** What is left of the cards' latest statement balances, which paying in full has to cover. */
  statementsCents: number
  /** Minimums first, then pay in full, then fastest. */
  options: PlanOption[]
}

/** The kinds of line that take the money free after bills, essentials, fun money and set-asides. */
const FREE_KINDS = new Set(['debt', 'emergency_fund', 'goal', 'savings'])

const sumOf = (split: PaycheckSplit, kinds: Set<string>) =>
  split.lines
    .filter((line) => kinds.has(line.kind))
    .reduce((sum, line) => sum + line.amountCents, 0)

/** What one card plan would do, given the facts every plan shares. Pure. */
export function planOption(
  facts: SplitFacts,
  cardPlan: CardPlan,
  shared: {
    progress: ProgressFacts
    period: { periodStart: IsoDate; nextPayday: IsoDate }
    flow: CashFlow
    budgetLeftCents: number | null
    outlooks: CardOutlook[]
  },
): PlanOption {
  const split = splitPaycheck({ ...facts, cardPlan })
  const tracked = trackSplit(split, shared.period, shared.progress)
  const { flow } = shared
  const held = planHolds(tracked.lines, flow.billsDue).reduce((sum, h) => sum + h.amountCents, 0)
  const left = flow.cashCents - flow.billsDueCents - flow.overdraftCents
  const safeCents = flow.cashKnown ? Math.max(0, left - held) : 0
  const { budgetLeftCents } = shared
  return {
    cardPlan,
    toCardsCents: sumOf(split, new Set(['debt'])),
    toCushionCents: sumOf(split, new Set(['emergency_fund'])),
    safeCents,
    leadCents: budgetLeftCents === null ? safeCents : Math.min(budgetLeftCents, safeCents),
    outlook: shared.outlooks.find((outlook) => outlook.cardPlan === cardPlan)!,
  }
}

/** The money plan as of today; null without a pay schedule, a usual paycheck or enough to plan from. */
export async function readMoneyPlan(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<MoneyPlan | null> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const period = await readPayPeriod(db, settings, today)
  if (!period) return null
  const { plan } = await readPlaybook(db, settings, today, now)
  const held = await setAsides(db, settings, today)
  const facts = await readSplitFacts(db, settings, today, {
    plan,
    setAsides: held,
    periodCadence: cadenceOf(periodConfig(settings)),
    payCadence: period.cadence,
  })
  if (!facts) return null
  const choice = planChoice(settings.savingsPlan)
  const current = splitPaycheck({ ...facts, ...choice })
  const window = { start: plan.periodStart, end: plan.nextPayday }
  // Every plan shares the bills and fun money categories, so one read serves all three.
  const progress = await readProgressFacts(db, current, window, today)
  const { budget, cashFlow: flow } = await budgetSummaryWithRoom(db, settings, now)
  const outlooks = cardOutlooks({
    debts: facts.debts,
    freeMonthlyCents: convertCadence(sumOf(current, FREE_KINDS), period.cadence, 'month'),
    cushionShortCents: facts.emergency.starterShortCents,
    cushionSharePercent: choice.cushionSharePercent,
    payoffOrder: choice.payoffOrder,
    today,
  })
  const shared = {
    progress,
    period: plan,
    flow,
    budgetLeftCents: budget.spendable?.budgetLeftCents ?? null,
    outlooks,
  }
  return {
    choice,
    paycheckCents: facts.paycheckCents,
    statementsCents: facts.debts.reduce((sum, debt) => sum + debt.statementCents, 0),
    options: outlooks.map(({ cardPlan }) => planOption(facts, cardPlan, shared)),
  }
}
