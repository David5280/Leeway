// The money plan side by side (savings/moneyPlan.ts): what each card plan
// would send from this paycheck, what would be safe to spend under it, and
// how the cards play out. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { safeToSpend } from '../src/domain/cashFlow.js'
import type { ProgressFacts } from '../src/domain/playbook/progress.js'
import { cardOutlooks } from '../src/domain/savings/planOutlook.js'
import { planDate } from '../src/domain/debtPayoff.js'
import {
  outlookFree,
  planOption,
  statementsLeft,
  outlookOf,
} from '../src/domain/savings/moneyPlan.js'
import { splitPaycheck, type PaycheckSplit, type SplitDebt } from '../src/domain/playbook/split.js'
import type { CardPlan } from '../src/domain/savings/planSettings.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { BASE, CARD, NOTHING_SENT, STORE_CARD } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const TODAY = '2026-11-17'

describe('outlookFree', () => {
  // $800 is left after the musts, whatever it goes to.
  const freeWith = (debts: SplitDebt[]) => outlookFree(splitPaycheck({ ...BASE, debts }), debts)

  it('counts what goes to cards and savings, a statement cleared free of interest included', () => {
    const free: SplitDebt = { ...STORE_CARD, paydownCents: 0, startsCharging: true }
    expect(freeWith([])).toBe(80_000)
    expect(freeWith([CARD])).toBe(80_000)
    expect(freeWith([CARD, free])).toBe(80_000)
  })

  it('leaves out a loan at a low rate, which is paid on its own schedule', () => {
    expect(freeWith([{ ...CARD, aprBps: 399 }])).toBe(75_000)
  })
})

describe('planOption', () => {
  const facts = { ...BASE, debts: [CARD] }
  const optionFor = (cardPlan: CardPlan, shared: Parameters<typeof planOption>[1]) =>
    planOption(splitPaycheck({ ...facts, cardPlan }), shared)
  const payday = {
    date: '2026-11-27',
    source: 'detected_income' as const,
    amountCents: 300_000,
    cadence: 'biweek' as const,
    estimate: false,
  }
  const nothingYet: ProgressFacts = {
    paidBills: new Set(),
    paidByAccount: new Map(),
    savedCents: 0,
    spentCents: 0,
    funSpentCents: 0,
  }
  const shared = (
    checking: { availableCents: number | null; balanceCents: number | null }[],
    kept: { held: number; chosenFresh: number } = { held: 0, chosenFresh: 0 },
  ) => ({
    progress: nothingYet,
    period: { periodStart: '2026-11-13', nextPayday: '2026-11-27' },
    flow: safeToSpend(checking, [], payday, TODAY, {
      holds: [
        { kind: 'debt' as const, label: 'Acme Card', accountId: 'acme', amountCents: kept.held },
      ],
      spendingLeftCents: null,
    }),
    chosenHeldCents: kept.chosenFresh,
    roomCents: 50_000,
    debts: [CARD],
    freeLeftCents: 80_000,
    outlooks: cardOutlooks({
      debts: [CARD],
      free: { monthlyCents: 100_000, costs: [], endings: [] },
      cushionShortCents: 0,
      cushionSharePercent: 50,
      payoffOrder: 'rate',
      sent: NOTHING_SENT,
      today: TODAY,
    }),
  })

  it("holds this paycheck's card and saving lines out of safe to spend, and leads with the tighter figure", () => {
    const cash = shared([{ availableCents: 200_000, balanceCents: 200_000 }])
    // $800 left after the phone bill and essentials, all to the card; only the minimum otherwise.
    expect(optionFor('split', cash)).toMatchObject({
      toCardsCents: 80_000,
      toCushionCents: 0,
      safeCents: 120_000,
      leadCents: 50_000,
    })
    // Minimums send the rest to savings, which is held all the same.
    expect(optionFor('minimums', cash)).toMatchObject({
      toCardsCents: 5_000,
      safeCents: 120_000,
    })
    expect(optionFor('minimums', cash).outlook.cardPlan).toBe('minimums')
  })

  it("reads the owner's own plan as the dashboard does, and the others moved by what they hold", () => {
    // The dashboard holds $600 by the split kept at payday; worked out today
    // the owner's plan (withSavings) would hold $800.
    const cash = shared([{ availableCents: 200_000, balanceCents: 200_000 }], {
      held: 60_000,
      chosenFresh: 80_000,
    })
    expect(optionFor('split', cash).safeCents).toBe(140_000)
    // Minimums hold the same $800 (the rest goes to savings), so it reads the same.
    expect(optionFor('minimums', cash).safeCents).toBe(140_000)
    // A plan that would hold less than the dashboard does today never holds below nothing.
    const tight = shared([{ availableCents: 200_000, balanceCents: 200_000 }], {
      held: 0,
      chosenFresh: 200_000,
    })
    expect(optionFor('split', tight).safeCents).toBe(200_000)
  })

  it('knows nothing safe to spend without a checking balance, and leads with it without a budget', () => {
    const unknown = {
      ...shared([{ availableCents: null, balanceCents: null }]),
      roomCents: null,
    }
    expect(optionFor('statement', unknown)).toMatchObject({ safeCents: 0, leadCents: 0 })
  })
})

describe('statementsLeft', () => {
  const debts = [
    { accountId: 'acme', statementCents: 200_000 },
    { accountId: 'beta', statementCents: 50_000 },
  ]
  const line = { kind: 'debt' as const, label: 'Card', dueDate: null, reason: '', goalId: null }
  const split = {
    lines: [
      { ...line, accountId: 'acme', amountCents: 200_000 },
      // $200 of this is past Beta's statement: extra toward its balance, not another's statement.
      { ...line, accountId: 'beta', amountCents: 70_000 },
    ],
  } as unknown as PaycheckSplit

  it('is nothing when the paycheck can still send every statement', () => {
    expect(statementsLeft(split, debts, 270_000)).toBe(0)
  })

  it('counts the card lines only as far as the paycheck still has money to send', () => {
    // What is left of a statement already has this period's payments off it, so
    // once the paycheck has sent all it had, all of it stays unpaid.
    expect(statementsLeft(split, debts, 0)).toBe(250_000)
    expect(statementsLeft(split, debts, 90_000)).toBe(160_000)
  })

  it('counts a statement with no line in the split as unpaid', () => {
    expect(statementsLeft({ lines: split.lines.slice(0, 1) }, debts, 270_000)).toBe(50_000)
  })
})

describe('get_money_plan', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)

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

  it('has nothing to compare without a pay schedule or enough to plan from', async () => {
    expect(await call('get_money_plan')).toBeNull()
    await insertBankAccount(ctx.db, { subtype: 'checking' })
    await call('set_pay', {
      pay: { amountCents: 210_000, cadence: 'biweek', nextPayday: '2026-11-27' },
    })
    expect(await call('get_money_plan')).toBeNull()
  })

  it('compares the three card plans for a paid owner with a card', async () => {
    const { accountId: checking } = await insertBankAccount(ctx.db, {
      subtype: 'checking',
      balanceCents: 300_000,
    })
    await insertPaychecks(ctx.db, checking, BIWEEKLY, 210_000)
    for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
      await insertBankTransaction(ctx.db, checking, {
        date,
        name: 'ACME STORE',
        amountCents: 50_000,
      })
    }
    const { accountId: card } = await insertBankAccount(ctx.db, {
      name: 'Acme Card',
      type: 'credit',
      // $300 charged since the $1,500 statement: spending, not debt carried.
      balanceCents: 180_000,
    })
    await ctx.db.query(
      `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date, minimum_payment_cents,
         last_statement_balance_cents)
       VALUES ($1, 'credit', '2026-11-20', 4000, 150000)`,
      [card],
    )
    await call('update_account', { id: card, aprPercent: 24.99 })

    const plan = (await call('get_money_plan'))!
    expect(plan.choice).toEqual({
      cardPlan: 'split',
      payoffOrder: 'rate',
      starterCushionCents: 100_000,
      cushionSharePercent: 50,
      debtFreeBy: null,
    })
    expect(plan.debtFreeGoal).toBeNull()
    const [minimums, statement, withSavings] = plan.options
    expect(minimums).toMatchObject({ cardPlan: 'minimums', toCardsCents: 4_000 })
    // With the cash carried in, both plans can pay the whole $1,500 statement.
    expect(statement).toMatchObject({ toCardsCents: 150_000, statementsLeftCents: 0 })
    expect(minimums!.statementsLeftCents).toBe(146_000)
    expect(withSavings!.toCardsCents).toBe(150_000)
    expect(withSavings!.toCushionCents).toBeGreaterThan(0)
    // Sent today, that clears it: there is no month left to wait.
    expect(withSavings!.outlook.debts).toMatchObject([{ id: card, months: 0, interestCents: 0 }])
    expect(withSavings!.outlook).toMatchObject({ months: 0, firstMonthCents: 0 })
    expect(minimums!.outlook.months).toBeGreaterThan(12)
    expect(withSavings!.outlook.interestSavedCents).toBeGreaterThan(0)
    // The plan only moves money between cards and savings: safe to spend holds both.
    expect(minimums!.safeCents).toBe(withSavings!.safeCents)

    // The owner's own plan sends what the paycheck plan shows, cash carried in included.
    const shown = (await call('get_payday_playbook')).split!
    const linesOf = (kind: string) =>
      shown.lines.filter((line) => line.kind === kind).reduce((sum, l) => sum + l.amountCents, 0)
    expect(shown.carriedCents).toBeGreaterThan(0)
    expect(plan.carriedCents).toBe(shown.carriedCents)
    expect(withSavings).toMatchObject({
      toCardsCents: linesOf('debt'),
      toCushionCents: linesOf('emergency_fund'),
      toBillsCents: linesOf('bill'),
      toSpendingCents: linesOf('essentials') + linesOf('fun'),
    })

    // The Debts page starts from the same $1,500 carried and the same payment today.
    const debts = await call('plan_debt_payoff', {})
    expect(debts.debts[0]).toMatchObject({ balanceCents: 180_000, carriedCents: 150_000 })
    expect(debts.minimumsOnly).toMatchObject({ months: 0, totalInterestCents: 0 })

    // One debt-free date: the owner's own plan, on the Debts page, Home and the check-in alike.
    const ownDate = {
      cardPlan: 'split',
      debtFreeDate: withSavings!.outlook.debtFreeDate,
      months: withSavings!.outlook.months,
      totalInterestCents: withSavings!.outlook.totalInterestCents,
      monthlyPaymentCents: withSavings!.outlook.firstMonthCents,
      costs: [],
    }
    expect(debts.yourPlan).toEqual(ownDate)
    // With no extra asked, the plans pay what the money plan pays the card this month.
    expect(debts.extraCents).toBe(0)
    expect((await call('get_checkin')).debts).toMatchObject({
      cardPlan: 'split',
      debtFreeDate: ownDate.debtFreeDate,
      totalInterestCents: ownDate.totalInterestCents,
    })

    // Paying statements in full keeps one pace all along, so the Debts page's
    // plan by the same order lands on exactly the money plan's date.
    await call('update_settings', { savingsPlan: { cardPlan: 'statement' } })
    const paid = await call('plan_debt_payoff', {})
    expect(paid.yourPlan).toMatchObject({
      cardPlan: 'statement',
      debtFreeDate: statement!.outlook.debtFreeDate,
    })
    expect(paid.avalanche).toMatchObject({
      months: statement!.outlook.months,
      totalInterestCents: statement!.outlook.totalInterestCents,
    })
    // An extra the owner types is planned as typed.
    expect((await call('plan_debt_payoff', { extraCents: 0 })).extraCents).toBe(0)

    // A debt free date, previewed: how the plan stands for it, and nothing saved.
    const preview = (await call('get_money_plan', { debtFreeBy: '2027-03-01' }))!
    expect(preview.choice.debtFreeBy).toBe('2027-03-01')
    expect(preview.debtFreeGoal).toMatchObject({ by: '2027-03-01', onTrack: true, fromFunCents: 0 })
    expect((await call('get_money_plan'))!.debtFreeGoal).toBeNull()
  })

  it('pays a yearly cost on the way, which moves the one debt free date', async () => {
    const { accountId: checking } = await insertBankAccount(ctx.db, {
      ...{ subtype: 'checking', balanceCents: 300_000 },
    })
    await insertPaychecks(ctx.db, checking, BIWEEKLY, 210_000)
    for (const date of ['2026-02-01', '2026-09-10', '2026-10-10', '2026-11-10']) {
      await insertBankTransaction(ctx.db, checking, { date, name: 'SHOP', amountCents: 150_000 })
    }
    const { accountId: card } = await insertBankAccount(ctx.db, {
      ...{ name: 'Acme Card', type: 'credit', balanceCents: 900_000 },
    })
    await call('update_account', { id: card, aprPercent: 24.99 })
    await call('update_settings', { savingsPlan: { cardPlan: 'statement' } })
    const before = await call('plan_debt_payoff', {})
    await insertBankTransaction(ctx.db, card, {
      ...{ date: '2026-02-10', name: 'ANNUAL MEMBERSHIP FEE', amountCents: 400_000 },
    })
    const after = await call('plan_debt_payoff', {})
    expect(after.yourPlan).toMatchObject({
      months: before.yourPlan!.months! + 1,
      costs: [{ amountCents: 400_000, inMonths: 3 }],
    })
    // The pace is the same, and every place that plans the debt lands on the same date.
    expect(after.extraCents).toBe(before.extraCents)
    expect(after[after.chosen].debtFreeDate).toBe(after.yourPlan!.debtFreeDate)
    expect((await call('get_horizon')).ahead!.plan.doneIn.cards).toBe(after.yourPlan!.months)
    // An extra the owner names is what they would pay, whatever else comes up.
    const named = await call('plan_debt_payoff', { extraCents: before.extraCents })
    expect(named[named.chosen].debtFreeDate).toBe(before.yourPlan!.debtFreeDate)
  })

  it('holds enough for a debt free date and the yearly cost on the way to it', async () => {
    const { accountId: checking } = await insertBankAccount(ctx.db, {
      ...{ subtype: 'checking', balanceCents: 210_000 },
    })
    await insertPaychecks(ctx.db, checking, BIWEEKLY, 210_000)
    for (const date of ['2026-02-01', '2026-09-10', '2026-10-10', '2026-11-10']) {
      await insertBankTransaction(ctx.db, checking, { date, name: 'SHOP', amountCents: 150_000 })
    }
    const food = await call('create_category', { name: 'Food', budgetCents: 50_000 })
    await call('create_category', { name: 'Hobbies', budgetCents: 200_000 })
    const { accountId: card } = await insertBankAccount(ctx.db, {
      ...{ name: 'Acme Card', type: 'credit', balanceCents: 900_000 },
    })
    await call('update_account', { id: card, aprPercent: 24.99 })
    await call('update_settings', {
      savingsPlan: { cardPlan: 'statement', essentialCategoryIds: [food.id] },
    })
    const goalNow = async () =>
      (await call('get_money_plan', { debtFreeBy: '2027-03-01' }))!.debtFreeGoal
    const before = await goalNow()
    await insertBankTransaction(ctx.db, card, {
      ...{ date: '2026-02-10', name: 'ANNUAL MEMBERSHIP FEE', amountCents: 60_000 },
    })
    const after = await goalNow()
    expect(before).toMatchObject({ onTrack: true })
    expect(after).toMatchObject({ onTrack: true })
    // The fee comes out of fun money too, a share from each paycheck until then.
    expect(after!.fromFunCents).toBeGreaterThan(before!.fromFunCents)
    // As things stand it takes a month longer.
    const [, statement] = (await call('get_money_plan'))!.options
    expect(statement!.outlook.debtFreeDate).toBe('2027-04-01')
  })

  it('dates the debts by the minimums alone without a money plan', async () => {
    const { accountId: card } = await insertBankAccount(ctx.db, {
      type: 'credit',
      balanceCents: 200_000,
    })
    await call('update_account', { id: card, aprPercent: 24.99 })
    const debts = await call('plan_debt_payoff', {})
    expect(debts).toMatchObject({ extraCents: 0, yourPlan: null })
    expect((await call('get_checkin')).debts).toMatchObject({
      cardPlan: null,
      debtFreeDate: debts.minimumsOnly.debtFreeDate,
    })
  })
})

describe('planDate', () => {
  it('has no date for a plan with no card worth paying down early', () => {
    const outlook = cardOutlooks({
      debts: [],
      free: { monthlyCents: 100_000, costs: [], endings: [] },
      cushionShortCents: 0,
      cushionSharePercent: 50,
      payoffOrder: 'rate',
      sent: NOTHING_SENT,
      today: TODAY,
    })
    expect(planDate({ ...outlookOf(outlook, 'statement'), costs: [] })).toBeNull()
    expect(planDate(null)).toBeNull()
  })
})
