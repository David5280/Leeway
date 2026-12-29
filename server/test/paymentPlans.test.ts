// Purchases paid off in monthly parts at 0% (paymentPlans/): how far along
// one is, what it leaves out of a card's statement, balance and interest,
// what it takes from the months ahead, and the asking when a minimum gives
// one away. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { paymentDue } from '../src/domain/liabilities/cardDue.js'
import type { BankDetails } from '../src/domain/liabilities/details.js'
import { statementLeft } from '../src/domain/liabilities/statement.js'
import { besidePlans, onPlans, planPaymentsDue } from '../src/domain/paymentPlans/ahead.js'
import { likelyPlan, type CardPurchase } from '../src/domain/paymentPlans/hint.js'
import {
  askedForPlans,
  balanceBesidePlans,
  laterOnPlans,
  laterOnStatement,
  monthlyPayment,
  paymentsAsked,
  plansLeft,
  type PaymentPlan,
} from '../src/domain/paymentPlans/plan.js'
import { freeByMonth } from '../src/domain/retirement/freeMoney.js'
import { actionCaller } from './actionCaller.js'
import { NO_DETAILS } from './bankDetails.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

/** A $1,200 couch bought on Nov 6 over 12 months: $100 a month. */
const plan = (fields: Partial<PaymentPlan> = {}): PaymentPlan => ({
  ...{ id: 'couch', accountId: 'card', name: 'Couch', amountCents: 120_000, months: 12 },
  startedOn: '2026-11-06',
  ...fields,
})

/** A card owing $1,500 on its Nov 10 statement, the couch and $300 more. */
const card = (details: Partial<BankDetails> = {}, paymentPlans = [plan()]) => ({
  ...{ id: 'card', name: 'Store Card', balanceCents: 150_000, paymentPlans },
  bankDetails: {
    ...NO_DETAILS,
    kind: 'credit' as const,
    lastStatementBalanceCents: 150_000,
    lastStatementDate: '2026-11-10',
    nextPaymentDueDate: '2026-12-05',
    minimumPaymentCents: 13_500,
    ...details,
  },
})

describe('how far along a plan is', () => {
  it('rounds a month up, so the last one is whatever is left', () => {
    expect(monthlyPayment(plan())).toBe(10_000)
    expect(monthlyPayment(plan({ amountCents: 100_000 }))).toBe(8_334)
  })

  it.each([
    ['before the purchase', '2026-11-05', 0],
    ['the day of it', '2026-11-06', 1],
    ['the statement after it', '2026-11-10', 1],
    ['a month on', '2026-12-10', 2],
    ['the last', '2027-10-10', 12],
    ['long after', '2030-01-10', 12],
  ])('counts one payment for each statement: %s', (_when, statementDate, asked) => {
    expect(paymentsAsked(plan(), statementDate)).toBe(asked)
  })

  it('leaves out one that is over, and any on a card with no statement to go by', () => {
    expect(plansLeft(card())).toMatchObject([{ paymentsLeft: 11, laterCents: 110_000 }])
    expect(plansLeft(card({ lastStatementDate: '2027-10-10' }))).toEqual([])
    expect(plansLeft(card({ lastStatementDate: null }))).toEqual([])
    expect(plansLeft({ paymentPlans: [plan()], bankDetails: null })).toEqual([])
  })
})

describe('what a plan leaves out', () => {
  it('leaves only its month in what keeps a statement free of interest', () => {
    // $300 of other buys and $100 of the couch.
    expect(statementLeft(card())).toBe(40_000)
    expect(statementLeft(card(), 15_000)).toBe(25_000)
    expect(statementLeft(card(), 60_000)).toBe(0)
    expect(statementLeft(card({}, []))).toBe(150_000)
  })

  it('leaves a purchase made since the statement out of the balance alone', () => {
    const since = card({}, [plan({ startedOn: '2026-11-12' })])
    expect(laterOnStatement(since)).toBe(0)
    expect(laterOnPlans(since)).toBe(120_000)
    expect(balanceBesidePlans(since)).toBe(30_000)
  })

  it('never takes a balance below zero', () => {
    expect(balanceBesidePlans({ ...card(), balanceCents: 90_000 })).toBe(0)
    expect(balanceBesidePlans({ ...card(), balanceCents: null })).toBe(0)
  })

  it('gives a payment due the same figure beside its minimum', () => {
    expect(paymentDue(card(), 0, '2026-11-17')).toMatchObject({
      ...{ minimumCents: 13_500, statementCents: 40_000, onPlansCents: 10_000 },
    })
    // Most of the minimum is paid, so no more of it can be the plan's.
    expect(paymentDue(card(), 9_000, '2026-11-17')?.onPlansCents).toBe(4_500)
  })

  it('knows what the latest statement asks for toward a plan', () => {
    const asked = (lastStatementDate: string | null, terms = {}) =>
      askedForPlans(card({ lastStatementDate }, [plan(terms)]))
    expect(asked('2026-11-10')).toBe(10_000)
    expect(asked('2026-11-05')).toBe(0)
    // The third and last of $1,000 is what the first two left.
    expect(asked('2027-01-10', { amountCents: 100_000, months: 3 })).toBe(33_332)
    expect(asked('2027-02-10', { amountCents: 100_000, months: 3 })).toBe(0)
    expect(asked(null)).toBe(0)
  })
})

describe('the months ahead', () => {
  const free = {
    monthlyCents: 50_000,
    costs: [],
    endings: [{ name: 'Car', monthlyCents: 30_000, inMonths: 3 }],
  }

  it('takes each month of a plan off the free money, until its last', () => {
    const left = besidePlans(free, onPlans([card()]))
    expect([1, 3, 4, 11, 12].map(freeByMonth(left))).toEqual([
      40_000, 40_000, 70_000, 70_000, 80_000,
    ])
  })

  it('changes nothing without a plan', () => {
    expect(besidePlans(free, onPlans([card({}, [])]))).toEqual(free)
  })

  it('is due with the statements after the latest, the last for what is left', () => {
    const short = card({}, [plan({ amountCents: 100_000, months: 3 })])
    expect(planPaymentsDue([short], '2027-12-31')).toEqual([
      { name: 'Couch', dueDate: '2027-01-05', amountCents: 33_334 },
      { name: 'Couch', dueDate: '2027-02-05', amountCents: 33_332 },
    ])
    expect(planPaymentsDue([short], '2027-01-05')).toHaveLength(1)
    expect(planPaymentsDue([card({ nextPaymentDueDate: null })], '2027-12-31')).toEqual([])
    expect(planPaymentsDue([{ ...card(), bankDetails: null }], '2027-12-31')).toEqual([])
  })
})

describe('a minimum that gives a plan away', () => {
  const bought = (amountCents: number, date = '2026-11-06', accountId = 'card'): CardPurchase => ({
    ...{ transactionId: `${amountCents}-${date}`, accountId, name: 'Couch', amountCents, date },
  })
  const open = card({}, [])

  it('finds the purchase and its months behind it, the largest first', () => {
    expect(likelyPlan(open, [bought(20_000), bought(120_000)])).toMatchObject({
      ...{ amountCents: 120_000, months: 12 },
    })
  })

  it('takes a month rounded either way', () => {
    // $1,000 over 12 months is $83.33 and a third.
    for (const minimumPaymentCents of [11_833, 11_834]) {
      const rounded = card({ minimumPaymentCents }, [])
      expect(likelyPlan(rounded, [bought(100_000)])?.months).toBe(12)
    }
  })

  it.each([
    ['another card', open, [bought(120_000, '2026-11-06', 'other')]],
    ['an older statement', open, [bought(120_000, '2026-10-10')]],
    ['a purchase since', open, [bought(120_000, '2026-11-11')]],
    ['an amount that does not add up', open, [bought(119_000)]],
    ['a plan entered already', card(), [bought(120_000)]],
    ['no minimum', card({ minimumPaymentCents: null }, []), [bought(120_000)]],
    ['no bank details', { ...open, bankDetails: null }, [bought(120_000)]],
  ])('asks nothing for %s', (_case, one, purchases) => {
    expect(likelyPlan(one, purchases)).toBeNull()
  })
})

describe('on the owner’s own cards', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call, callError } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  })

  /** A card with a Nov 10 statement that charged this much interest, its minimum due Dec 5. */
  async function bankCard(name: string, statementCents: number, minimum: number, interest = 0) {
    const { accountId } = await insertBankAccount(ctx.db, {
      ...{ name, type: 'credit', balanceCents: statementCents },
    })
    await ctx.db.query(
      `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date, minimum_payment_cents,
         last_statement_balance_cents, last_statement_date, interest_charged_cents, apr_bps)
       VALUES ($1, 'credit', '2026-12-05', $2, $3, '2026-11-10', $4, 2499)`,
      [accountId, minimum, statementCents, interest],
    )
    return accountId
  }

  const couch = (accountId: string) =>
    insertBankTransaction(ctx.db, accountId, {
      ...{ date: '2026-11-06', name: 'COUCH SHOP', amountCents: 120_000 },
    })

  /** A plan for the couch, as the owner would enter it. */
  const terms = (accountId: string) => ({
    ...{ accountId, name: 'Couch', amountCents: 120_000, months: 12, startedOn: '2026-11-06' },
  })

  it('asks about the purchase, then keeps it once the owner says so', async () => {
    const id = await bankCard('Store Card', 150_000, 13_500)
    await couch(id)
    const before = await call('list_payment_plans')
    expect(before.plans).toEqual([])
    expect(before.asking).toMatchObject({ amountCents: 120_000, months: 12 })
    expect(before.purchases).toMatchObject([{ accountId: id, amountCents: 120_000 }])

    await call('add_payment_plan', terms(id))
    expect(await call('list_payment_plans')).toMatchObject({
      plans: [
        {
          ...{ name: 'Couch', monthlyCents: 10_000, paymentsLeft: 11, laterCents: 110_000 },
          ...{ lastDueOn: '2027-11-05', cardName: 'Test Store Card' },
        },
      ],
      // Taken, so it is neither asked about nor offered again.
      ...{ asking: null, purchases: [] },
    })
  })

  it('stops asking about a purchase the owner says is on none', async () => {
    const id = await bankCard('Store Card', 150_000, 13_500)
    await couch(id)
    const { asking } = await call('list_payment_plans')
    const { transactionId } = asking!
    await call('refuse_payment_plan', { transactionId })
    await call('refuse_payment_plan', { transactionId })
    expect(await call('list_payment_plans')).toEqual({ plans: [], asking: null, purchases: [] })
  })

  it('says no last day while the bank gives the card no due date', async () => {
    const id = await bankCard('Store Card', 150_000, 13_500)
    await ctx.db.query('UPDATE account_liabilities SET next_payment_due_date = NULL')
    await call('add_payment_plan', terms(id))
    expect((await call('list_payment_plans')).plans).toMatchObject([{ lastDueOn: null }])
  })

  it('refuses a plan it could not keep up with, or has already', async () => {
    const id = await bankCard('Store Card', 150_000, 13_500)
    const { accountId: checking } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    const { accountId: silent } = await insertBankAccount(ctx.db, { name: 'Quiet', type: 'credit' })
    const refusal = async (input: object) => (await callError('add_payment_plan', input)).message
    expect(await refusal(terms(checking))).toBe('A 0% plan goes on a credit card')
    expect(await refusal(terms(silent))).toContain('sends no statement dates for Test Quiet')
    expect(await refusal({ ...terms(id), startedOn: '2026-11-18' })).toContain('today or earlier')
    await call('add_payment_plan', terms(id))
    expect(await refusal(terms(id))).toBe('That purchase is on a plan already')
  })

  it('takes one off again', async () => {
    const id = await bankCard('Store Card', 150_000, 13_500)
    const { id: planId } = await call('add_payment_plan', terms(id))
    await call('remove_payment_plan', { id: planId })
    expect((await call('list_payment_plans')).plans).toEqual([])
    expect((await callError('remove_payment_plan', { id: planId })).code).toBe('not_found')
  })

  it('sends what the statement no longer needs to the card that charges', async () => {
    const { accountId: checking } = await insertBankAccount(ctx.db, {
      ...{ subtype: 'checking', balanceCents: 260_000 },
    })
    await insertPaychecks(ctx.db, checking, BIWEEKLY, 260_000)
    const store = await bankCard('Store Card', 150_000, 13_500)
    const acme = await bankCard('Acme Card', 900_000, 20_000, 9_000)
    // Nothing to the safety fund, so every dollar freed can be seen.
    await call('update_settings', { savingsPlan: { cushionSharePercent: 0 } })
    const sent = async () => {
      const lines = (await call('get_payday_playbook')).split!.lines
      return Object.fromEntries(
        lines.filter((line) => line.kind === 'debt').map((line) => [line.accountId, line]),
      )
    }
    const before = await sent()
    expect(before[store]!.amountCents).toBe(150_000)

    // The kept paycheck plan is made again at once.
    await call('add_payment_plan', terms(store))
    const after = await sent()
    expect(after[store]).toMatchObject({
      ...{ amountCents: 40_000, reason: 'Pays all but your 0% plan, so it costs no interest.' },
    })
    expect(after[acme]!.amountCents - before[acme]!.amountCents).toBe(110_000)
  })

  it('takes its months out of what a month leaves, on the plan and as usually lived', async () => {
    const { accountId: checking } = await insertBankAccount(ctx.db, {
      ...{ subtype: 'checking', balanceCents: 260_000 },
    })
    await insertPaychecks(ctx.db, checking, BIWEEKLY, 260_000)
    const store = await bankCard('Store Card', 150_000, 13_500)
    await ctx.db.query(`UPDATE account_liabilities SET next_payment_due_date = '2026-11-20'`)
    const before = (await call('get_horizon')).ahead!
    await call('add_payment_plan', terms(store))
    const { ahead, paychecks } = await call('get_horizon')
    expect(ahead!.facts.monthlyCents).toBe(before.facts.monthlyCents - 10_000)
    expect(ahead!.facts.endings).toEqual([{ name: 'Couch', monthlyCents: 10_000, inMonths: 11 }])
    expect(ahead!.usual).toMatchObject({
      ...{ onPlansCents: 10_000, monthlyCents: before.usual!.monthlyCents - 10_000 },
    })
    // The month after the one the statement asks for is due from a later paycheck.
    const due = paychecks!.stretches.flatMap((stretch) => stretch.due)
    expect(due.filter((item) => item.name === 'Couch')).toMatchObject([
      { date: '2026-12-20', amountCents: 10_000, accountId: null },
    ])
    // So the card's own payment that month is the rest of its minimum.
    const later = due.filter((item) => item.accountId === store && item.estimated)
    expect(later).toMatchObject([{ date: '2026-12-20', amountCents: 3_500 }])
  })
})
