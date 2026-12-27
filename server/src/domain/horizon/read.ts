// The Horizon, read fresh: what to do with the money today and why, the
// paychecks just ahead, the months until the cards and goals are done, and
// what the same money could become by retirement. One read for Home and for an
// assistant. Every part comes with the facts it was worked out from, so the app
// can work out any other choice with the very same functions.
// Suggestions only: nothing here moves money.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { cadenceOf, convertCadence } from '../../lib/periods.js'
import { listEveryBill } from '../bills.js'
import { setAsides } from '../budgetReport.js'
import { getCashFlow, type CashFlow } from '../cashFlow.js'
import { goalReading } from '../goalProgress.js'
import { listGoals } from '../goals.js'
import type { OnPlans } from '../paymentPlans/ahead.js'
import type { TrackedLine } from '../playbook/progress.js'
import type { PaycheckSplit, SplitDebt } from '../playbook/split.js'
import { splitDebts } from '../playbook/splitDebts.js'
import { splitGoals } from '../playbook/splitFacts.js'
import { getFinancialProfile, type FinancialProfile } from '../profile/profile.js'
import type { Band } from '../retirement/projection.js'
import type { CouldStop } from '../retirement/stopping.js'
import { readPlanBasis, type PlanBasis } from '../savings/moneyPlan.js'
import { periodConfig, type Settings } from '../settings.js'
import {
  lookAhead,
  lookAtUsual,
  paidOffBy,
  type Ahead,
  type AheadChoice,
  type AheadFacts,
} from './ahead.js'
import { addedLater, couldStopWith, laterFacts, type LaterFacts } from './later.js'
import { coverShort, type Kept } from './coverShort.js'
import type { SavingFacts } from './extraCash.js'
import { finishedLately, type Finished } from './finished.js'
import { laterFinishes, type LaterFinish } from './laterFinish.js'
import { leftOf, movesToday, type MovesToday } from './moves.js'
import { isClose, nextDollarUses, type DollarUse } from './nextDollar.js'
import { ownersList } from './ownersList.js'
import { everydayOf, readStretches } from './readStretches.js'
import { readUsualPace, type UsualPace } from './usualPace.js'
import { sparesAfter, tightestPaycheck, type Stretch } from './stretches.js'

/** The paychecks just ahead, each with what it leaves spare. */
export interface PaychecksAhead {
  stretches: Stretch[]
  /** What this pay period's plan keeps in checking for a paycheck that falls short. */
  heldCents: number
  /** What each leaves spare once today's moves are made and every later one is covered, in the same order. */
  spareCents: number[]
  /** What is kept for the paychecks that fall short, and from which (coverShort.ts). */
  kept: Kept[]
  /** The place of the paycheck with the least to spare; null with none in sight. */
  tightest: number | null
  /** Statements free of interest that one of them can still finish in time (laterFinish.ts). */
  finishes: LaterFinish[]
}

export interface Horizon {
  today: IsoDate
  payday: Pick<CashFlow, 'nextPayday' | 'paydaySource' | 'paydayEstimate' | 'daysToSpend'>
  now: MovesToday & Pick<CashFlow, 'cashKnown' | 'cashCents'>
  /** What the next spare dollar earns or saves in a year, best place first, and whether the top two are a toss-up. */
  nextDollar: { uses: DollarUse[]; close: boolean }
  /** Loans and plans that had their last payment lately, their money free again (finished.ts). */
  finished: Finished[]
  /** Null, with the two below, without a pay schedule, a usual paycheck or enough to plan from. */
  paychecks: PaychecksAhead | null
  /** The months until the cards and goals are done: the facts, the choice the plan makes, and how it plays out. */
  ahead: {
    facts: AheadFacts
    choice: AheadChoice
    plan: Ahead
    /**
     * A usual month in full (usualPace.ts) and the same choice on what it leaves: no plan when more goes
     * out than comes in. Null with too little to go by.
     */
    usual: (UsualPace & { plan: Ahead | null }) | null
  } | null
  /** By retirement; null until the owner gives a birth year too. */
  later: (LaterFacts & { addedBand: Band; couldStop: CouldStop | null }) | null
}

/** What the budget sets aside for each goal in a month. */
async function readSetAsideMonthly(db: Db, settings: Settings, today: IsoDate) {
  const cadence = cadenceOf(periodConfig(settings))
  const held = await setAsides(db, settings, today)
  return new Map(held.map((one) => [one.goalId, convertCadence(one.amountCents, cadence, 'month')]))
}

/** The paychecks just ahead, with the cards today's moves pay off left out of what comes due. */
async function readPaychecks(
  db: Db,
  settings: Settings,
  today: IsoDate,
  flow: CashFlow,
  plan: { lines: TrackedLine[]; steady: PaycheckSplit },
  { facts, choice }: NonNullable<Horizon['ahead']>,
): Promise<PaychecksAhead> {
  const stretches = await readStretches(db, settings, today, plan.steady, {
    cashCents: flow.cashCents - flow.overdraftCents,
    everydayLeftCents: everydayOf(plan.lines) + flow.cardChargesCents,
  })
  const heldCents = leftOf(plan.lines, 'next_bills')
  const spares = sparesAfter(stretches, paidOffBy(facts, choice.toCardsCents))
  const { spareCents, kept } = coverShort(stretches, spares, heldCents)
  return {
    stretches,
    heldCents,
    spareCents,
    kept,
    tightest: tightestPaycheck(stretches, spareCents),
    finishes: laterFinishes(facts, choice.toCardsCents, stretches, spareCents),
  }
}

/** A usual month in full, and the months ahead on what it leaves. */
async function readUsual(
  db: Db,
  settings: Settings,
  today: IsoDate,
  profile: FinancialProfile,
  { facts, choice, plans }: { facts: AheadFacts; choice: AheadChoice; plans: OnPlans },
): Promise<NonNullable<Horizon['ahead']>['usual']> {
  const setAside = facts.goals.reduce((sum, goal) => sum + goal.setAsideMonthlyCents, 0)
  const held = { setAsideCents: setAside, onPlansCents: plans.monthlyCents }
  const pace = await readUsualPace(db, settings, profile, held, today)
  return pace && { ...pace, plan: lookAtUsual(facts, pace.monthlyCents, choice) }
}

/** The months ahead under the moves the plan makes today. */
async function readAheadOf(
  db: Db,
  settings: Settings,
  today: IsoDate,
  profile: FinancialProfile,
  { facts: split, choice: planned, free, share, plans }: PlanBasis,
): Promise<NonNullable<Horizon['ahead']>> {
  const { goals, order } = ownersList(
    split.emergency,
    splitGoals(await listGoals(db, goalReading(settings, today))),
    await readSetAsideMonthly(db, settings, today),
    planned,
  )
  const facts = {
    debts: split.debts,
    payoffOrder: planned.payoffOrder,
    minimumsOnly: planned.cardPlan === 'minimums',
    ...free,
    goals,
  }
  const choice = {
    order,
    toCardsCents: share.toCardsCents,
    toGoalsCents: share.toSavingsCents,
  }
  const usual = await readUsual(db, settings, today, profile, { facts, choice, plans })
  return { facts, choice, plan: lookAhead(facts, choice), usual }
}

/** The next dollar's uses, less the statements a later paycheck finishes in time: those cost nothing. */
function readNextDollar(
  debts: SplitDebt[],
  { retirement, employerAddsPercent }: Settings,
  finishes: LaterFinish[],
): Horizon['nextDollar'] {
  const waiting = new Set(finishes.map((one) => one.accountId))
  const uses = nextDollarUses(
    debts.filter((debt) => !waiting.has(debt.accountId)),
    { returnPercent: retirement.returnPercent, employerAddsPercent },
  )
  return { uses, close: isClose(uses) }
}

/** Without a plan no cash is known to be extra, so there is nothing to share out. */
const NOTHING_TO_SAVE: SavingFacts = {
  emergency: { goalId: null, starterShortCents: 0, shortCents: 0, homed: false },
  goals: [],
}

/** Today's money before a paycheck can be planned: only what is due has a claim on it. */
async function readWithoutPlan(db: Db, settings: Settings, today: IsoDate) {
  const flow = await getCashFlow(db, settings, today)
  const debts = await splitDebts(db, today, flow.nextPayday)
  const { cardPlan } = settings.savingsPlan
  const moves = movesToday({ today, lines: [], debts, cardPlan, saving: NOTHING_TO_SAVE, flow })
  return { flow, debts, moves }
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
  const { flow, debts, moves } = basis
    ? { ...basis, debts: basis.facts.debts }
    : await readWithoutPlan(db, settings, today)
  const { nextPayday, paydaySource, paydayEstimate, daysToSpend, cashKnown, cashCents } = flow
  const shared = {
    today,
    finished: finishedLately(await listEveryBill(db, today), today),
    payday: { nextPayday, paydaySource, paydayEstimate, daysToSpend },
    now: { ...moves, cashKnown, cashCents },
  }
  if (!basis) {
    const nextDollar = readNextDollar(debts, settings, [])
    return { ...shared, nextDollar, paychecks: null, ahead: null, later: null }
  }

  const profile = await getFinancialProfile(db, settings, today)
  const ahead = await readAheadOf(db, settings, today, profile, basis)
  const plan = { lines: basis.shown?.lines ?? [], steady: basis.steady }
  const paychecks = await readPaychecks(db, settings, today, flow, plan, ahead)
  const later = laterFacts(profile.retirement, basis.free)
  return {
    ...shared,
    nextDollar: readNextDollar(debts, settings, paychecks.finishes),
    paychecks,
    ahead,
    later: later && {
      ...later,
      addedBand: addedLater(later, ahead.plan),
      couldStop: couldStopWith(profile.retirement, ahead),
    },
  }
}
