// An example Horizon for tests: two cards (one still free of interest), three
// goals and two months of paychecks, worked out by the server's own functions
// from a few made-up facts, so what a test sees always adds up.

import { paychecksAfter } from '../../../server/src/domain/horizon/afterToday'
import { CARDS, lookAhead } from '../../../server/src/domain/horizon/ahead'
import { coverShort } from '../../../server/src/domain/horizon/coverShort'
import { addedLater, type LaterFacts } from '../../../server/src/domain/horizon/later'
import type { Move } from '../../../server/src/domain/horizon/move'
import { isClose, nextDollarUses } from '../../../server/src/domain/horizon/nextDollar'
import type { Horizon } from '../../../server/src/domain/horizon/read'
import type { UsualPace } from '../../../server/src/domain/horizon/usualPace'
import { shareOut } from '../../../server/src/domain/horizon/share'
import {
  sparesOf,
  stretchesAhead,
  tightestPaycheck,
  type DueItem,
} from '../../../server/src/domain/horizon/stretches'
import type { SplitDebt } from '../../../server/src/domain/playbook/split'

const TODAY = '2026-03-10'
const FREE_CARD = 'free-card'
const OLD_CARD = 'old-card'

export const move = (fields: Partial<Move>): Move => ({
  kind: 'pay_debt',
  name: 'Card',
  billId: null,
  accountId: null,
  goalId: null,
  amountCents: 0,
  mustCents: 0,
  extraCents: 0,
  dueDate: null,
  late: false,
  reason: '',
  keepsFree: false,
  yearlyCents: 0,
  ...fields,
})

const debt = (fields: Partial<SplitDebt>): SplitDebt => ({
  accountId: '',
  name: '',
  paydownCents: 0,
  statementCents: 0,
  aprBps: null,
  interestCents: 0,
  minimumCents: 0,
  minimumDueCents: 0,
  dueDate: null,
  ...fields,
})

const DEBTS = [
  debt({
    accountId: FREE_CARD,
    name: 'Everyday card',
    statementCents: 180_000,
    startsCharging: true,
    aprBps: 2600,
    minimumCents: 4_000,
    dueDate: '2026-04-04',
  }),
  debt({
    accountId: OLD_CARD,
    name: 'Old card',
    paydownCents: 620_000,
    statementCents: 620_000,
    aprBps: 2800,
    interestCents: 14_467,
    minimumCents: 15_000,
    dueDate: '2026-04-02',
  }),
]

export const FREE_MOVE = move({
  name: 'Everyday card',
  accountId: FREE_CARD,
  amountCents: 180_000,
  dueDate: '2026-04-04',
  reason: 'It charges no interest yet',
  keepsFree: true,
  yearlyCents: 46_800,
})

export const CARD_MOVE = move({
  name: 'Old card',
  accountId: OLD_CARD,
  amountCents: 20_000,
  dueDate: '2026-04-02',
  reason: 'It charges the most interest.',
  yearlyCents: 5_600,
})

const GOALS = [
  { id: 'trip', name: 'Lake trip', remainingCents: 240_000 },
  { id: 'fund', name: 'Emergency fund', remainingCents: 900_000 },
  { id: 'roof', name: 'New roof', remainingCents: 1_500_000 },
].map((goal) => ({ ...goal, setAsideMonthlyCents: 0, sharePercent: 100 }))

const bill = (name: string, date: string, amountCents: number, accountId: string | null = null) =>
  ({
    name,
    date,
    amountCents,
    billId: accountId ? null : name,
    accountId,
    estimated: false,
  }) satisfies DueItem

const DUE = [
  bill('Internet', '2026-03-16', 8_000),
  bill('Rent', '2026-04-01', 140_000),
  bill('Water', '2026-04-02', 15_000),
  bill('Old card', '2026-04-02', 15_000, OLD_CARD),
  bill('Everyday card', '2026-04-04', 4_000, FREE_CARD),
  bill('Internet', '2026-04-16', 8_000),
  bill('Old card', '2026-05-02', 15_000, OLD_CARD),
  bill('Everyday card', '2026-05-04', 4_000, FREE_CARD),
]

const LATER: LaterFacts = {
  monthlyCents: 110_000,
  costs: [],
  endings: [],
  age: 36,
  atAge: 65,
  monthsToGo: 348,
  returnPercent: 6,
  inflationPercent: 2.5,
  alreadyBand: { low: 1, mid: 2, high: 3 },
}

/** What a test changes in the example: money today, which the rest follows, or any other part as given. */
export type HorizonChanges = Partial<Omit<Horizon, 'now'>> & { now?: Partial<Horizon['now']> }

/** The example, with anything a test changes in it. */
export function exampleHorizon({ now, ...changes }: HorizonChanges = {}): Horizon {
  const moves = {
    moves: [FREE_MOVE, CARD_MOVE],
    keptCents: 88_000,
    funLeftCents: 52_000,
    unplannedCents: 0,
    shortCents: 0,
    cashKnown: true,
    cashCents: 340_000,
    ...now,
  }
  const facts = {
    debts: DEBTS,
    payoffOrder: 'rate' as const,
    minimumsOnly: false,
    monthlyCents: LATER.monthlyCents,
    endings: LATER.endings,
    costs: LATER.costs,
    goals: GOALS,
  }
  const { toCardsCents, toSavingsCents } = shareOut(moves, { toCardsCents: null, splurgeCents: 0 })
  const choice = {
    order: [CARDS, 'trip', 'fund', 'roof'],
    toCardsCents,
    toGoalsCents: toSavingsCents,
  }
  const plan = lookAhead(facts, choice)
  const uses = nextDollarUses(DEBTS, { ...LATER, employerAddsPercent: null })
  const stretches = stretchesAhead({
    today: TODAY,
    paydays: ['2026-03-20', '2026-04-03', '2026-04-17', '2026-05-01'],
    paycheckCents: 290_000,
    cashCents: 340_000,
    due: DUE,
    everydayLeftCents: 132_000,
    everydayPerPaycheckCents: 150_000,
  })
  const heldCents = 0
  const after = paychecksAfter(stretches, facts, { toCardsCents, heldCents })
  return {
    today: TODAY,
    payday: {
      nextPayday: '2026-03-20',
      paydaySource: 'pay_period',
      paydayEstimate: false,
      daysToSpend: 10,
    },
    now: moves,
    nextDollar: { uses, close: isClose(uses) },
    paychecks: { ...after, stretches, heldCents },
    finished: [],
    ahead: { facts, choice, plan, usual: null },
    later: { ...LATER, addedBand: addedLater(LATER, plan), couldStop: null },
    ...changes,
  }
}

/** A usual month of $5,800 in pay that leaves this much, everyday spending taking the rest. */
export function usualLeaving(
  monthlyCents: number,
  parts: Partial<UsualPace> = {},
): UsualPace & { plan: null; swing: null } {
  const { yearlySavedCents = 0, sentAwayLast = null, bigFunCents, ...rest } = parts
  const held = {
    billsCents: 150_000,
    sentAwayCents: 0,
    yearlyCents: 0,
    bigCents: 0,
    setAsideCents: 0,
    onPlansCents: 0,
    ...rest,
  }
  const payCents = 580_000
  const taken = Object.values(held).reduce((sum, cents) => sum + cents, 0)
  return {
    payCents,
    ...held,
    yearlySavedCents,
    // Every big purchase was for fun unless a test says otherwise.
    bigFunCents: bigFunCents ?? held.bigCents,
    sentAwayLast,
    everydayCents: payCents - taken - monthlyCents,
    monthlyCents,
    plan: null,
    swing: null,
  }
}

/** The example at a pace that leaves this much a month, where its plan has $1,100. */
export function pacedHorizon(monthlyCents: number | null, debts?: []): Horizon {
  const { ahead, ...rest } = exampleHorizon()
  const facts = debts ? { ...ahead!.facts, debts } : ahead!.facts
  const usual = monthlyCents === null ? null : usualLeaving(monthlyCents)
  return { ...rest, ahead: { ...ahead!, facts, usual } }
}

/**
 * The example with nothing due from the Mar 20 paycheck and $1,800 from the
 * one on Apr 3, which falls $400 short on its own. `heldCents` is what today's
 * plan keeps for it already.
 */
export function shortPaycheckHorizon(heldCents = 0): Horizon {
  const { paychecks, ...rest } = exampleHorizon()
  const [today, before, short] = paychecks!.stretches
  const taxes = bill('Taxes', '2026-04-10', 180_000)
  const stretches = [today!, { ...before!, due: [] }, { ...short!, due: [taxes] }]
  const { spareCents, kept } = coverShort(stretches, sparesOf(stretches), heldCents)
  const tightest = tightestPaycheck(stretches, spareCents)
  return { ...rest, paychecks: { ...paychecks!, stretches, heldCents, spareCents, kept, tightest } }
}
