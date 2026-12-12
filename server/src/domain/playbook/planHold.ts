// What safe to spend holds back for the money plan (savings/planSettings.ts):
// the part of this pay period's kept paycheck split that still has to leave
// checking for cards, the emergency fund, goals and savings. Without it, the
// dollars the plan sends to a card would read as free to spend until the
// card's due date came inside the pay period.
//
// Bills, essentials and fun money hold nothing here: bills are taken out of
// safe to spend already (cashFlow.ts), and essentials and fun money are the
// spending itself. Set-asides stay with the budget, which holds them already.
//
// The same read gives the spending money the split still leaves (its
// essentials and fun money, less what was spent since payday): the one
// figure for what can be spent while a split stands (spendable.ts).

import type { Db } from '../../db/pool.js'
import { addDays, type IsoDate } from '../../lib/dates.js'
// Type only: cashFlow.ts reads the hold, so a value import would be a cycle.
import type { BillDue } from '../cashFlow.js'
import { paidBetween, type CurrentPay } from '../pay/current.js'
import { planChoice } from '../savings/planSettings.js'
import type { Settings } from '../settings.js'
import { readCurrentKeptSplit } from './keptPlans.js'
import { trackSplit, type TrackedLine } from './progress.js'
import { readProgressFacts } from './progressFacts.js'
import type { SplitKind } from './split.js'

/** One line of the plan that safe to spend holds money back for. */
export interface PlanHold {
  kind: SplitKind
  /** The card, fund, goal or savings it is for, as the split names it. */
  label: string
  amountCents: number
}

/** What the split kept for the pay period running leaves today. */
export interface PlanState {
  holds: PlanHold[]
  /** Spending money the split still leaves (spendingLeft); null while no split is kept. */
  spendingLeftCents: number | null
}

/** No split kept: nothing held, and no spending money planned. */
const NO_PLAN: PlanState = { holds: [], spendingLeftCents: null }

/** The kinds of line that are spending money: limits to stay under, not money to move. */
const SPENDING_KINDS: ReadonlySet<SplitKind> = new Set(['essentials', 'fun'])

/** The kinds of line whose money has to move out of checking for the plan. */
const HELD_KINDS: ReadonlySet<SplitKind> = new Set(['debt', 'emergency_fund', 'goal', 'savings'])

/**
 * What each line of the tracked split still needs from checking: its amount
 * less what already went toward it. A card's minimum due before payday is in
 * the bills before payday while it is owed, so it is held there and not
 * here, and the first payments made go toward it; no dollar is held twice. Pure.
 */
export function planHolds(lines: TrackedLine[], billsDue: BillDue[]): PlanHold[] {
  const inBills = new Set(billsDue.flatMap((due) => (due.accountId ? [due.accountId] : [])))
  return lines
    .filter((line) => HELD_KINDS.has(line.kind))
    .map((line) => {
      const minimum = line.accountId && inBills.has(line.accountId) ? line.minimumCents : 0
      const left = line.amountCents - minimum - Math.max(0, line.doneCents - minimum)
      return { kind: line.kind, label: line.label, amountCents: Math.max(0, left) }
    })
    .filter((hold) => hold.amountCents > 0)
}

/**
 * The spending money the tracked split still leaves: its essentials and fun
 * money less what was spent on them, moved by how far the paycheck that
 * landed differs from the one the split planned for. Below zero once
 * spending runs past it. Pure.
 */
export function spendingLeft(lines: TrackedLine[], paycheckDiffCents: number): number {
  const left = lines
    .filter((line) => SPENDING_KINDS.has(line.kind))
    .reduce((sum, line) => sum + line.amountCents - line.doneCents, 0)
  return left + paycheckDiffCents
}

/**
 * How far the pay that landed in the pay period differs from the paycheck
 * the split planned for; 0 until a paycheck has posted, as the split's own
 * figure is all there is to go by. Pure.
 */
export function paycheckDiff(
  pay: CurrentPay,
  period: { periodStart: IsoDate; nextPayday: IsoDate },
  plannedCents: number,
): number {
  const landed = paidBetween(pay, period.periodStart, addDays(period.nextPayday, -1))
  return landed > 0 ? landed - plannedCents : 0
}

/**
 * What the plan holds back today, and the spending money it leaves: nothing
 * until a split is kept for the pay period running (playbook/keepPlan.ts
 * keeps one soon after payday), or while the kept one was made by other plan
 * choices than the owner's now.
 */
export async function readPlanState(
  db: Db,
  settings: Settings,
  today: IsoDate,
  billsDue: BillDue[],
  pay: CurrentPay,
): Promise<PlanState> {
  const kept = await readCurrentKeptSplit(db, today, planChoice(settings.savingsPlan))
  if (!kept) return NO_PLAN
  const period = { start: kept.periodStart, end: kept.nextPayday }
  const progress = await readProgressFacts(db, settings, kept.split, period, today)
  const { lines } = trackSplit(kept.split, kept, progress)
  return {
    holds: planHolds(lines, billsDue),
    spendingLeftCents: spendingLeft(lines, paycheckDiff(pay, kept, kept.split.paycheckCents)),
  }
}
