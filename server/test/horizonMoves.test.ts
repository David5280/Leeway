import { describe, expect, it } from 'vitest'
import type { BillDue } from '../src/domain/billsAhead.js'
import { movesToday, type MoveFacts } from '../src/domain/horizon/moves.js'
import { trackSplit, type ProgressFacts } from '../src/domain/playbook/progress.js'
import { splitPaycheck, type SplitDebt, type SplitFacts } from '../src/domain/playbook/split.js'
import { BASE, CARD, MET_FUND, STORE_CARD } from './fixtures/split.js'

const TODAY = '2026-11-14'

/** $800 billed at 29.99%, free of interest until Dec 2. */
const FREE: SplitDebt = { ...STORE_CARD, paydownCents: 0, startsCharging: true }
/** What CARD needs before payday. */
const MINIMUM: BillDue = {
  billId: null,
  accountId: CARD.accountId,
  name: 'Acme Card payment',
  dueDate: '2026-11-20',
  amountCents: 5_000,
  overdue: false,
}
const PHONE: BillDue = {
  billId: 'phone',
  name: 'Phone',
  dueDate: '2026-11-18',
  amountCents: 20_000,
  overdue: false,
}
/** $3,100 and $500 of it for fun: $300 is left for the cards and savings. */
const PLAN: SplitFacts = {
  ...BASE,
  paycheckCents: 310_000,
  spending: { ...BASE.spending, funCents: 50_000 },
}
const NOTHING_DONE: ProgressFacts = {
  paidBills: new Set(),
  paidByAccount: new Map(),
  savedCents: 0,
  spentCents: 0,
  funSpentCents: 0,
}

/** The moves of a paycheck that just landed, and nothing done yet, but for the changes given. */
function moves(
  plan: Partial<SplitFacts> = {},
  flow: Partial<MoveFacts['flow']> = {},
  done: Partial<ProgressFacts> = {},
  { today = TODAY, cardPlan = 'split' }: Partial<Pick<MoveFacts, 'today' | 'cardPlan'>> = {},
) {
  const facts = { ...PLAN, ...plan }
  const period = { periodStart: '2026-11-13', nextPayday: '2026-11-27' }
  const { lines } = trackSplit(splitPaycheck(facts), period, { ...NOTHING_DONE, ...done })
  return movesToday({
    today,
    lines,
    debts: facts.debts,
    cardPlan,
    saving: facts,
    flow: {
      nextPayday: '2026-11-27',
      cashKnown: true,
      cashCents: 310_000,
      overdraftCents: 0,
      billsDue: [PHONE],
      cardChargesCents: 0,
      cardBillsCents: 0,
      ...flow,
    },
  })
}

/** Each move as its name and amount, in order. */
const list = (result: ReturnType<typeof moves>) =>
  result.moves.map((move) => [move.name, move.amountCents])

describe('movesToday', () => {
  it('leaves what a later paycheck needs in checking, and never as a move', () => {
    const keepAhead = { cents: 10_000, payday: '2026-12-11' }
    const plain = moves({ debts: [CARD] }, { billsDue: [PHONE, MINIMUM] })
    const keeping = moves({ debts: [CARD], keepAhead }, { billsDue: [PHONE, MINIMUM] })
    expect(list(keeping)).toEqual([['Acme Card', 30_000]])
    expect(keeping.keptCents).toBe(plain.keptCents + 10_000)
    expect(keeping.funLeftCents).toBe(plain.funLeftCents)
    expect(keeping.unplannedCents).toBe(0)
  })

  it('sends what the plan leaves, minimum included, to the card that costs most', () => {
    const result = moves({ debts: [CARD] }, { billsDue: [PHONE, MINIMUM] })
    expect(result).toEqual({
      moves: [
        {
          kind: 'pay_debt',
          name: 'Acme Card',
          billId: null,
          accountId: 'card-a',
          goalId: null,
          amountCents: 40_000,
          mustCents: 5_000,
          extraCents: 0,
          dueDate: '2026-11-20',
          late: false,
          reason: 'Your highest rate, 24.99%, so extra saves the most here.',
          keepsFree: false,
          yearlyCents: 9_996,
        },
      ],
      keptCents: 220_000,
      funLeftCents: 50_000,
      unplannedCents: 0,
      shortCents: 0,
    })
  })

  it('leads with clearing a statement that is still free of interest', () => {
    const result = moves(
      { debts: [{ ...CARD, aprBps: 3_199 }, FREE], paycheckCents: 400_000 },
      { cashCents: 400_000, billsDue: [PHONE, MINIMUM] },
    )
    expect(list(result)).toEqual([
      ['Store Card', 80_000],
      ['Acme Card', 50_000],
    ])
    expect(result.moves[0]).toMatchObject({ keepsFree: true, yearlyCents: 23_992 })
  })

  it('follows the order of the plan, whatever order the debts come in', () => {
    const cheaper = { ...CARD, accountId: 'card-c', name: 'Plain Card', aprBps: 1_499 }
    const debts = [cheaper, { ...CARD, paydownCents: 30_000, statementCents: 30_000 }]
    const due = [PHONE, MINIMUM, { ...MINIMUM, accountId: 'card-c' }]
    expect(list(moves({ debts }, { billsDue: due }))).toEqual([
      ['Acme Card', 30_000],
      ['Plain Card', 10_000],
    ])
  })

  it('says so when the cash can no longer clear a free statement whole', () => {
    const plan = { debts: [FREE], paycheckCents: 400_000 }
    const [move] = moves(plan, { cashCents: 280_000 }).moves
    expect(move).toMatchObject({
      amountCents: 60_000,
      keepsFree: false,
      reason:
        'Part of the statement. What stays unpaid is charged interest, and so is each new purchase.',
    })
  })

  it('puts a payment due in the next few days ahead of one that saves more', () => {
    const soon = { ...MINIMUM, dueDate: '2026-11-17' }
    const result = moves(
      { debts: [CARD, FREE], paycheckCents: 400_000 },
      { cashCents: 400_000, billsDue: [PHONE, soon] },
    )
    expect(list(result).map(([name]) => name)).toEqual(['Acme Card', 'Store Card'])
  })

  it('leads with an overdraft, then a late bill, and says how far the cash falls short', () => {
    const late = {
      ...PHONE,
      name: 'Water',
      dueDate: '2026-11-10',
      overdue: true,
      amountCents: 6_000,
    }
    const result = moves(
      { debts: [CARD] },
      { cashCents: 0, overdraftCents: 4_000, billsDue: [MINIMUM, late, PHONE] },
    )
    // Extra to the card waits: only its minimum is still asked for.
    expect(list(result)).toEqual([
      ['Checking', 4_000],
      ['Water', 6_000],
      ['Acme Card', 5_000],
    ])
    expect(result.moves[1]).toMatchObject({ kind: 'pay_bill', billId: 'phone', late: true })
    expect(result).toMatchObject({ keptCents: 220_000, shortCents: 235_000, funLeftCents: 0 })
  })

  it('takes overspending out of the last moves first, never out of bills or essentials', () => {
    const plan = {
      debts: [{ ...CARD, paydownCents: 10_000, statementCents: 10_000 }],
      emergency: { ...MET_FUND, shortCents: 500_000 },
    }
    const all = moves(plan, { billsDue: [PHONE, MINIMUM] })
    expect(list(all)).toEqual([
      ['Acme Card', 10_000],
      ['Emergency fund', 30_000],
    ])
    // $700 of the cash is already gone.
    const short = moves(plan, { cashCents: 240_000, billsDue: [PHONE, MINIMUM] })
    expect(list(short)).toEqual([
      ['Acme Card', 10_000],
      ['Emergency fund', 10_000],
    ])
    expect(short.moves[1]!.yearlyCents).toBe(400)
    expect(short).toMatchObject({ funLeftCents: 0, shortCents: 0 })
  })

  it('has nothing left to send once the plan is done, and keeps the fun money', () => {
    const result = moves(
      { debts: [CARD] },
      { cashCents: 270_000 },
      { paidByAccount: new Map([['card-a', 40_000]]) },
    )
    expect(result).toMatchObject({ moves: [], funLeftCents: 50_000, unplannedCents: 0 })
  })

  it('keeps cash for what was put on cards, and for money set aside', () => {
    const setAsides = [
      { goalId: 'trip', name: 'Trip', amountCents: 15_000, kind: 'set_aside' as const },
    ]
    const result = moves({ setAsides }, { cardChargesCents: 12_000, cardBillsCents: 3_000 })
    expect(result.keptCents).toBe(20_000 + 200_000 + 15_000 + 12_000 + 3_000)
  })

  it('goes by the plan alone while no balance is known', () => {
    const result = moves({ debts: [CARD] }, { cashKnown: false, cashCents: 0, billsDue: [MINIMUM] })
    expect(list(result)).toEqual([['Acme Card', 40_000]])
    expect(result).toMatchObject({ funLeftCents: 50_000, shortCents: 0 })
  })

  it('still asks for what is due without a plan', () => {
    const result = movesToday({
      today: TODAY,
      lines: [],
      debts: [CARD],
      cardPlan: 'split',
      saving: PLAN,
      flow: {
        nextPayday: '2026-11-27',
        cashKnown: true,
        cashCents: 50_000,
        overdraftCents: 0,
        billsDue: [MINIMUM],
        cardChargesCents: 0,
        cardBillsCents: 0,
      },
    })
    expect(list(result)).toEqual([['Acme Card', 5_000]])
    expect(result.moves[0]!.reason).toBe("The minimum due before payday, so there's no late fee.")
    expect(result.unplannedCents).toBe(45_000)
  })

  it('counts nothing saved on a card that charges no interest, or whose rate is unknown', () => {
    const promotion = { ...CARD, paydownCents: 0, startsCharging: false }
    const unknown = { ...CARD, accountId: 'card-c', aprBps: null }
    const due = [MINIMUM, { ...MINIMUM, accountId: 'card-c' }]
    const result = moves({ debts: [promotion, unknown] }, { billsDue: due })
    expect(result.moves.slice(0, 2).map((move) => move.yearlyCents)).toEqual([0, 0])
  })
})

describe('cash no plan covers', () => {
  /** $300 more in checking than the plan knows of. */
  const EXTRA = { cashCents: 340_000 }

  it('goes to the card that costs most, and says how much of the move it is', () => {
    const [first] = moves({ debts: [CARD] }, EXTRA).moves
    expect(first).toMatchObject({
      name: 'Acme Card',
      amountCents: 70_000,
      extraCents: 30_000,
      yearlyCents: 17_493,
    })
  })

  it('clears a statement still free of interest first, which then leads', () => {
    // The plan sends $400 to the statement: $400 short of clearing it.
    const result = moves({ debts: [CARD, FREE] }, { cashCents: 390_000 })
    expect(result.moves[0]).toMatchObject({
      name: 'Store Card',
      amountCents: 80_000,
      keepsFree: true,
      reason: 'Pays off the statement, so it costs no interest.',
    })
    expect(list(result)[1]).toEqual(['Acme Card', 40_000])
    expect(result.unplannedCents).toBe(0)
  })

  it('pays a card the plan was done with, up to what it carries, then savings', () => {
    const small = { ...CARD, paydownCents: 10_000, statementCents: 10_000, minimumCents: 0 }
    const paid = { paidByAccount: new Map([['card-a', 10_000]]), savedCents: 30_000 }
    // Charged again since: $80 more to pay down than the plan sent.
    const again = { ...small, paydownCents: 8_000 }
    const { lines } = trackSplit(
      splitPaycheck({ ...PLAN, debts: [small] }),
      { periodStart: '2026-11-13', nextPayday: '2026-11-27' },
      { ...NOTHING_DONE, ...paid },
    )
    const result = movesToday({
      today: TODAY,
      lines,
      debts: [again],
      cardPlan: 'split',
      saving: PLAN,
      flow: {
        nextPayday: '2026-11-27',
        cashKnown: true,
        cashCents: 300_000,
        overdraftCents: 0,
        billsDue: [PHONE],
        cardChargesCents: 0,
        cardBillsCents: 0,
      },
    })
    expect(list(result)).toEqual([
      ['Acme Card', 8_000],
      ['Savings or investing', 22_000],
    ])
    expect(result.moves[0]!.reason).toBe('This money has no other job before payday.')
  })

  it('goes to savings with no card worth paying early, or when only minimums are the plan', () => {
    const cheapLoan = { ...CARD, aprBps: 399 }
    expect(list(moves({ debts: [cheapLoan] }, EXTRA))).toEqual([
      ['Acme Card', 5_000],
      ['Savings or investing', 65_000],
    ])
    const minimums = moves({ debts: [CARD] }, EXTRA, {}, { cardPlan: 'minimums' })
    expect(minimums.moves[0]).toMatchObject({ name: 'Acme Card', extraCents: 0 })
  })

  it('goes to the fund and the goals still open once no debt needs it, then to savings', () => {
    // The plan has $400 for the fund, half of what it lacks.
    const emergency = { ...MET_FUND, goalId: 'fund', starterShortCents: 0, shortCents: 80_000 }
    const goals = [{ goalId: 'trip', name: 'Trip', remainingCents: 40_000 }]
    const saving = (cashCents: number) => moves({ emergency, goals }, { cashCents })
    expect(list(saving(340_000))).toEqual([['Emergency fund', 70_000]])
    expect(list(saving(420_000))).toEqual([
      ['Emergency fund', 80_000],
      ['Trip', 40_000],
      ['Savings or investing', 30_000],
    ])
    expect(saving(420_000).moves[1]).toMatchObject({ goalId: 'trip', extraCents: 40_000 })
  })

  it('leaves out what checking already holds back for a goal', () => {
    const goals = [{ goalId: 'trip', name: 'Trip', remainingCents: 60_000 }]
    const setAsides = [
      { goalId: 'trip', name: 'Trip', amountCents: 10_000, kind: 'set_aside' as const },
    ]
    // $100 of the $600 is set aside, and the plan sends $300 of the rest.
    expect(list(moves({ goals, setAsides }, { cashCents: 350_000 }))).toEqual([
      ['Trip', 50_000],
      ['Savings or investing', 20_000],
    ])
  })

  it('stays put when it is small, or when payday is so near it may be the next paycheck', () => {
    expect(moves({ debts: [CARD] }, { cashCents: 312_000 }).unplannedCents).toBe(2_000)
    const near = moves({ debts: [CARD] }, EXTRA, {}, { today: '2026-11-24' })
    expect(near.unplannedCents).toBe(30_000)
    expect(near.moves[0]).toMatchObject({ amountCents: 40_000, extraCents: 0 })
  })
})
