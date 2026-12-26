// The Horizon, read fresh: what to do with the money today and why, the
// paychecks just ahead, the months until the cards and goals are done, and
// what the same money could become by retirement. One read for Home and for an
// assistant. Every part comes with the facts it was worked out from, so the app
// can work out any other choice with the very same functions.
// Suggestions only: nothing here moves money.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { cadenceOf, convertCadence } from '../../lib/periods.js'
import { setAsides } from '../budgetReport.js'
import { listAccounts } from '../accounts.js'
import { getCashFlow, readBillsAhead, type CashFlow } from '../cashFlow.js'
import { goalReading } from '../goalProgress.js'
import { listGoals } from '../goals.js'
import { paydaysAhead } from '../pay/payday.js'
import { readCurrentPay } from '../pay/source.js'
import type { TrackedLine } from '../playbook/progress.js'
import type { PaycheckSplit, SplitFacts } from '../playbook/split.js'
import { splitDebts } from '../playbook/splitDebts.js'
import { openGoals, toFill } from '../playbook/splitFacts.js'
import { getFinancialProfile } from '../profile/profile.js'
import type { Band } from '../retirement/projection.js'
import { readPlanBasis } from '../savings/moneyPlan.js'
import type { PlanChoice } from '../savings/planSettings.js'
import { periodConfig, type Settings } from '../settings.js'
import {
  CARDS,
  debtsAfter,
  lookAhead,
  type Ahead,
  type AheadChoice,
  type AheadFacts,
  type AheadGoal,
} from './ahead.js'
import { addedLater, laterFacts, type LaterFacts } from './later.js'
import { movesToday, type MovesToday } from './moves.js'
import { isClose, nextDollarUses, type DollarUse } from './nextDollar.js'
import {
  dueAhead,
  paydaysNeededTo,
  sparesAfter,
  stretchesAhead,
  tightestPaycheck,
  stretchesEnd,
  type Stretch,
} from './stretches.js'

/** The starter cushion's entry in the owner's list, and the rest of the emergency fund's. */
export const CUSHION = 'cushion'
export const FUND = 'fund'

/** The paychecks just ahead, each with what it leaves spare. */
export interface PaychecksAhead {
  stretches: Stretch[]
  /** What each leaves spare once today's moves are made, in the same order. */
  spareCents: number[]
  /** The place of the paycheck with the least to spare; null with none in sight. */
  tightest: number | null
}

export interface Horizon {
  today: IsoDate
  payday: Pick<CashFlow, 'nextPayday' | 'paydaySource' | 'paydayEstimate' | 'daysToSpend'>
  now: MovesToday & Pick<CashFlow, 'cashKnown' | 'cashCents'>
  /** What the next spare dollar earns or saves in a year, best place first, and whether the top two are a toss-up. */
  nextDollar: { uses: DollarUse[]; close: boolean }
  /** Null, with the two below, without a pay schedule, a usual paycheck or enough to plan from. */
  paychecks: PaychecksAhead | null
  /** The months until the cards and goals are done: the facts, the choice the plan makes, and how it plays out. */
  ahead: { facts: AheadFacts; choice: AheadChoice; plan: Ahead } | null
  /** By retirement; null until the owner gives a birth year too. */
  later: (LaterFacts & { addedBand: Band }) | null
}

/**
 * Everything to save up for, in the owner's order, with the cards among them:
 * the starter cushion shares the free money with the cards, and the rest of
 * the emergency fund and the goals follow once the cards are clear. A plan
 * that pays only minimums has the cards last. Pure.
 */
export function ownersList(
  emergency: SplitFacts['emergency'],
  goals: SplitFacts['goals'],
  setAsideMonthly: ReadonlyMap<string, number>,
  choice: Pick<PlanChoice, 'cardPlan' | 'cushionSharePercent'>,
): Pick<AheadChoice, 'order'> & { goals: AheadGoal[] } {
  const entry = (id: string, name: string, remainingCents: number, goalId: string | null) => ({
    id,
    name,
    remainingCents,
    setAsideMonthlyCents: (goalId && setAsideMonthly.get(goalId)) || 0,
    sharePercent: 100,
  })
  const { starterShortCents, shortCents, goalId } = emergency
  const cushion = {
    ...entry(CUSHION, 'Starter cushion', starterShortCents, null),
    sharePercent: choice.cushionSharePercent,
  }
  const rest = [
    entry(FUND, 'Emergency fund', shortCents - starterShortCents, goalId),
    ...goals.map((goal) => entry(goal.goalId, goal.name, goal.remainingCents, goal.goalId)),
  ]
  const open = (list: AheadGoal[]) => list.filter((goal) => goal.remainingCents > 0)
  const first = open([cushion])
  const after = open(rest)
  const ids = (list: AheadGoal[]) => list.map((goal) => goal.id)
  const order =
    choice.cardPlan === 'minimums'
      ? [...ids(first), ...ids(after), CARDS]
      : [...ids(first), CARDS, ...ids(after)]
  return { goals: [...first, ...after], order }
}

/** What the budget sets aside for each goal in a month. */
async function readSetAsideMonthly(db: Db, settings: Settings, today: IsoDate) {
  const cadence = cadenceOf(periodConfig(settings))
  const held = await setAsides(db, settings, today)
  return new Map(held.map((one) => [one.goalId, convertCadence(one.amountCents, cadence, 'month')]))
}

const EVERYDAY_KINDS = new Set(['essentials', 'fun', 'set_aside'])

/** What a plan's lines give everyday spending and set-asides, less anything already spent. */
const everydayOf = (lines: (PaycheckSplit['lines'][number] & { doneCents?: number })[]): number =>
  lines
    .filter((line) => EVERYDAY_KINDS.has(line.kind))
    .reduce((sum, line) => sum + Math.max(0, line.amountCents - (line.doneCents ?? 0)), 0)

/** The paychecks just ahead, with the cards today's moves pay off left out of what comes due. */
async function readPaychecks(
  db: Db,
  settings: Settings,
  today: IsoDate,
  flow: CashFlow,
  plan: { lines: TrackedLine[]; steady: PaycheckSplit },
  paidOffIds: ReadonlySet<string>,
): Promise<PaychecksAhead> {
  const pay = await readCurrentPay(db, settings, today)
  const paydays = paydaysAhead(pay, settings, today, paydaysNeededTo(today))
  const end = stretchesEnd(today, paydays)
  const bills = await readBillsAhead(db, await listAccounts(db, false), today, end)
  const stretches = stretchesAhead({
    today,
    paydays,
    paycheckCents: plan.steady.paycheckCents,
    cashCents: flow.cashCents - flow.overdraftCents,
    due: dueAhead(bills, end),
    everydayLeftCents: everydayOf(plan.lines) + flow.cardChargesCents,
    everydayPerPaycheckCents: everydayOf(plan.steady.lines),
  })
  const spareCents = sparesAfter(stretches, paidOffIds)
  return { stretches, spareCents, tightest: tightestPaycheck(stretches, spareCents) }
}

/** The Horizon as of today. */
export async function readHorizon(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<Horizon> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const basis = await readPlanBasis(db, settings, today, now)
  const flow = await getCashFlow(db, settings, today)
  const debts = basis?.facts.debts ?? (await splitDebts(db, today, flow.nextPayday))
  const lines = basis?.shown?.lines ?? []
  const moves = movesToday({ today, lines, debts, flow })
  const uses = nextDollarUses(debts, settings.retirement)
  const { nextPayday, paydaySource, paydayEstimate, daysToSpend, cashKnown, cashCents } = flow
  const shared = {
    today,
    payday: { nextPayday, paydaySource, paydayEstimate, daysToSpend },
    now: { ...moves, cashKnown, cashCents },
    nextDollar: { uses, close: isClose(uses) },
  }
  if (!basis) return { ...shared, paychecks: null, ahead: null, later: null }

  const { facts: split, choice: planned, steady, freeMonthlyCents } = basis
  const { goals, order } = ownersList(
    split.emergency,
    openGoals(await listGoals(db, goalReading(settings, today))).map(toFill),
    await readSetAsideMonthly(db, settings, today),
    planned,
  )
  const facts: AheadFacts = {
    debts,
    payoffOrder: planned.payoffOrder,
    monthlyCents: freeMonthlyCents,
    goals,
  }
  const toDebts = moves.moves.filter((move) => move.kind === 'pay_debt')
  const choice = { order, toCardsCents: toDebts.reduce((sum, move) => sum + move.amountCents, 0) }
  const plan = lookAhead(facts, choice)
  const cleared = debtsAfter(debts, choice.toCardsCents, planned.payoffOrder)
    .filter((debt) => debt.paydownCents === 0 && debt.statementCents === 0)
    .map((debt) => debt.accountId)
  const profile = await getFinancialProfile(db, settings, today)
  const later = laterFacts(profile.retirement, freeMonthlyCents)
  return {
    ...shared,
    paychecks: await readPaychecks(db, settings, today, flow, { lines, steady }, new Set(cleared)),
    ahead: { facts, choice, plan },
    later: later && { ...later, addedBand: addedLater(later, plan) },
  }
}
