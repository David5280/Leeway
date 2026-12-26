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
import { listAccounts } from '../accounts.js'
import { getCashFlow, readBillsAhead, type CashFlow } from '../cashFlow.js'
import { goalReading } from '../goalProgress.js'
import { listGoals } from '../goals.js'
import { paydaysAhead } from '../pay/payday.js'
import { readCurrentPay } from '../pay/source.js'
import type { TrackedLine } from '../playbook/progress.js'
import type { PaycheckSplit, SplitDebt } from '../playbook/split.js'
import { splitDebts } from '../playbook/splitDebts.js'
import { openGoals, toFill } from '../playbook/splitFacts.js'
import { getFinancialProfile } from '../profile/profile.js'
import type { Band } from '../retirement/projection.js'
import type { CouldStop } from '../retirement/stopping.js'
import { readPlanBasis, type PlanBasis } from '../savings/moneyPlan.js'
import { periodConfig, type Settings } from '../settings.js'
import { lookAhead, paidOffBy, type Ahead, type AheadChoice, type AheadFacts } from './ahead.js'
import { addedLater, couldStopWith, laterFacts, type LaterFacts } from './later.js'
import type { SavingFacts } from './extraCash.js'
import { finishedLately, type Finished } from './finished.js'
import { laterFinishes, type LaterFinish } from './laterFinish.js'
import { movesToday, type MovesToday } from './moves.js'
import { isClose, nextDollarUses, type DollarUse } from './nextDollar.js'
import { ownersList } from './ownersList.js'
import {
  dueAhead,
  paydaysNeededTo,
  sparesAfter,
  stretchesAhead,
  tightestPaycheck,
  stretchesEnd,
  type Stretch,
} from './stretches.js'

/** The paychecks just ahead, each with what it leaves spare. */
export interface PaychecksAhead {
  stretches: Stretch[]
  /** What each leaves spare once today's moves are made, in the same order. */
  spareCents: number[]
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
  ahead: { facts: AheadFacts; choice: AheadChoice; plan: Ahead } | null
  /** By retirement; null until the owner gives a birth year too. */
  later: (LaterFacts & { addedBand: Band; couldStop: CouldStop | null }) | null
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
  { facts, choice }: NonNullable<Horizon['ahead']>,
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
  const spareCents = sparesAfter(stretches, paidOffBy(facts, choice.toCardsCents))
  return {
    stretches,
    spareCents,
    tightest: tightestPaycheck(stretches, spareCents),
    finishes: laterFinishes(facts, choice.toCardsCents, stretches, spareCents),
  }
}

/** The months ahead under the moves the plan makes today. */
async function readAheadOf(
  db: Db,
  settings: Settings,
  today: IsoDate,
  { facts: split, choice: planned, free, share }: PlanBasis,
): Promise<NonNullable<Horizon['ahead']>> {
  const { goals, order } = ownersList(
    split.emergency,
    openGoals(await listGoals(db, goalReading(settings, today))).map(toFill),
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
  return { facts, choice, plan: lookAhead(facts, choice) }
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

  const ahead = await readAheadOf(db, settings, today, basis)
  const plan = { lines: basis.shown?.lines ?? [], steady: basis.steady }
  const paychecks = await readPaychecks(db, settings, today, flow, plan, ahead)
  const { retirement } = await getFinancialProfile(db, settings, today)
  const later = laterFacts(retirement, basis.free)
  return {
    ...shared,
    nextDollar: readNextDollar(debts, settings, paychecks.finishes),
    paychecks,
    ahead,
    later: later && {
      ...later,
      addedBand: addedLater(later, ahead.plan),
      couldStop: couldStopWith(retirement, later, ahead.plan),
    },
  }
}
