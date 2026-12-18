import { describe, expect, it } from 'vitest'
import type { Budget, SpendingPace } from '../../api/client'
import { budgetFor, category, heldToCash, transaction } from '../../test/fake'
import { mathSentence } from '../drill'
import { money as formatMoney } from '../money'
import { inAndOut, recentDrill } from './activity'
import { budgetDetail, leewayDrill, spendingTrend, spendingUsual, spentDrill } from './budget'
import { paceDrill } from './pace'

/** Whole dollars, as the app shows amounts in drill-downs. */
const money = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' })
const said = (budget: { math: Parameters<typeof mathSentence>[0] }) =>
  mathSentence(budget.math, money)

const groceries = category('Groceries', { budgetCents: 60000 })
const dining = category('Dining out', { budgetCents: 20000 })
const fun = category('Fun')
const paycheck = category('Paycheck', { kind: 'income' })
const categories = [groceries, dining, fun, paycheck]

/** November, day 17 of 30: $200 on groceries, $240 dining, $50 fun, $45 unsorted, $2,500 in. */
const budget: Budget = budgetFor(categories, [
  { categoryId: groceries.id, amountCents: 20000 },
  { categoryId: dining.id, amountCents: 24000 },
  { categoryId: fun.id, amountCents: 5000 },
  { categoryId: null, amountCents: 4500 },
  { categoryId: paycheck.id, amountCents: -250000 },
])

const row = (name: string) => budget.categories.find((one) => one.name === name)!

describe('budgetDetail', () => {
  it("words a row's budget: what is left, how far over, or none", () => {
    expect(budgetDetail(row('Groceries'), money)).toBe('$400 left of $600')
    expect(budgetDetail(row('Dining out'), money)).toBe('Over its $200 budget by $40')
    expect(budgetDetail(row('Fun'), money)).toBe('No budget')
  })
})

describe('leewayDrill', () => {
  it('takes all spending from the budgets, a day at a time', () => {
    const drill = leewayDrill(budget, money)
    // Fun has no budget and $45 is unsorted: both come out of the same money.
    expect(said(drill)).toBe(
      'Left to spend $265 = Budgets this period $800 minus spent in them $440 minus spent without a budget $95',
    )
    expect(drill.figure).toEqual({ cents: 26500, tone: undefined })
    expect(drill.math.note).toBe('That is about $19 a day for the next 14 days.')
    // Only categories with a budget are listed; Fun has none.
    expect(drill.items!.rows.map((one) => one.label)).toEqual(['Groceries', 'Dining out'])
    expect(drill.more).toEqual({ to: '/spending', label: 'Open budgets' })
  })

  it('says how far over the budgets are, in red', () => {
    const over = budgetFor(categories, [{ categoryId: groceries.id, amountCents: 84000 }])
    const drill = leewayDrill(over, money)
    expect(said(drill)).toBe(
      'Over budget by $40 = Budgets this period $800 minus spent in them $840',
    )
    expect(drill.figure).toEqual({ cents: -4000, tone: 'problem' })
    expect(drill.math.note).toBeUndefined()
  })

  it('holds back what goals set aside, and gives a safe amount per day', () => {
    const roomy = budgetFor(categories, [{ categoryId: groceries.id, amountCents: 20000 }], {
      setAsides: [{ goalId: 'g', name: 'Bike', color: '#E0622D', amountCents: 10000 }],
    })
    const drill = leewayDrill(roomy, money)
    expect(said(drill)).toBe(
      'Left to spend $500 = Budgets this period $800 minus spent in them $200 minus set aside for goals $100',
    )
    expect(drill.math.note).toMatch(/^That is about \$36 a day for the next 14 days\./)
    expect(drill.subtitle).toBe('Day 17 of 30')
  })

  it("spreads a paycheck plan's money a day to payday, not to the budget period's end", () => {
    // $300 left in the plan with payday Nov 27: 10 days, where the budget has 14.
    const held = heldToCash(budget, 500_000, [], 30_000)
    expect(held.spendable).toMatchObject({ limitedBy: 'plan', daysToSpend: 10, note: null })
    const drill = leewayDrill(held, money)
    expect(drill.math.note).toBe('That is about $30 a day for the next 10 days.')
  })

  it('says "1 day" on the last day', () => {
    const last = { ...budget, totals: { ...budget.totals, leewayCents: 100, safePerDayCents: 100 } }
    const drill = leewayDrill(
      { ...last, period: { ...last.period, daysLeft: 0, daysToSpend: 1 } },
      money,
    )
    expect(drill.math.note).toMatch(/for the next 1 day\./)
  })
})

describe('spentDrill and spendingTrend', () => {
  it('adds budgeted, unbudgeted and unsorted spending, against this point last period', () => {
    const drill = spentDrill(budget, 'month')
    expect(said(drill)).toBe(
      'Spent $535 = Categories with a budget $440 plus categories without one $50 plus not yet sorted $45',
    )
    expect(drill.usual).toEqual(spendingUsual(budget, 'month'))
    expect(drill.usual).toMatchObject({ basis: 'this point last month', subject: 'spent' })
    expect(drill.items!.rows.map((one) => one.label)).toEqual(['Dining out', 'Groceries', 'Fun'])
    expect(drill.trend).toBeUndefined()
  })

  it('leaves the unsorted term out when everything has a category', () => {
    const sorted = budgetFor(categories, [{ categoryId: fun.id, amountCents: 5000 }])
    expect(spentDrill(sorted, 'week').math.terms).toHaveLength(2)
  })

  it('opens each category in the period it was spent in', () => {
    const past = { ...budget, period: { ...budget.period, offset: -2 } }
    expect(spentDrill(past, 'month').items!.rows[0]!.to).toMatch(/period=-2/)
  })

  it('draws spending each period once there are two', () => {
    const periods = [
      { start: '2026-10-01', spentCents: 90000 },
      { start: '2026-11-01', spentCents: 53500 },
    ] as Parameters<typeof spendingTrend>[0]
    expect(spendingTrend(periods, 'month')).toEqual({
      points: [
        { date: '2026-10-01', cents: 90000 },
        { date: '2026-11-01', cents: 53500 },
      ],
      label: 'Spending each month',
      description: 'What went out in each of the last 2 months, this one so far last.',
    })
    expect(spendingTrend(periods!.slice(0, 1), 'month')).toBeUndefined()
    expect(spendingTrend(undefined, 'month')).toBeUndefined()
  })
})

describe('paceDrill', () => {
  const pace = {
    categoryIds: [groceries.id, dining.id],
    budgetCents: 80000,
    cumulative: [{ date: '2026-11-17', cents: 44000 }],
    projectedCents: 96000,
  } as SpendingPace

  it('adds the rest at the last four weeks’ rate, warning when it lands over', () => {
    const drill = paceDrill(pace, budget, true)
    expect(said(drill)).toBe(
      'Lands near $960 = Spent so far $440 plus the rest at your last 4 weeks’ rate $520',
    )
    expect(drill.figure).toEqual({ cents: 96000, tone: 'warn' })
    // It opens on Spending, which holds the budgets, so it leads nowhere else.
    expect(drill.more).toBeUndefined()
    // It is measured against the budget, not a usual month, and says so.
    expect(drill.usual).toMatchObject({ usualCents: 80000, heading: 'Compared with the budget' })
    expect(drill.items!.rows.map((one) => one.label)).toEqual(['Groceries', 'Dining out'])
  })

  it('reports only what was spent in a past period', () => {
    const drill = paceDrill({ ...pace, cumulative: [] }, budget, false)
    expect(said(drill)).toBe('Spent $0 = Spent in the period $0')
    expect(drill.figure.tone).toBeUndefined()
  })
})

describe('recentDrill', () => {
  const known = new Map([[groceries.id, groceries]])
  const txs = [
    transaction({
      id: '1',
      date: '2026-11-17',
      name: 'MARKET',
      categoryId: groceries.id,
      amountCents: 8450,
    }),
    transaction({ id: '2', date: '2026-11-16', name: 'PAY', amountCents: -250000 }),
    transaction({
      id: '3',
      date: '2026-11-15',
      name: 'MOVE',
      categoryId: 'cat-transfer',
      amountCents: 50000,
    }),
    transaction({ id: '4', date: '2026-11-14', name: 'HIDDEN', amountCents: 999, excluded: true }),
  ]

  it('adds money out less money in, leaving out transfers and excluded charges', () => {
    expect(inAndOut(txs, (id) => (id === 'cat-transfer' ? 'transfer' : null))).toEqual({
      outCents: 8450,
      inCents: 250000,
    })
    const drill = recentDrill(txs, known)
    expect(drill.figure).toEqual({ text: '4 transactions' })
    expect(drill.math.result.value).toEqual({ cents: 8450 - 250000 })
    // A category the list does not know is a transfer, drawn as one.
    expect(drill.items!.rows[2]!.icon).toEqual({ category: null, transfer: true })
    expect(drill.items!.rows[0]!.icon).toEqual({ category: groceries, transfer: false })
  })

  it('counts one transaction in the singular', () => {
    expect(recentDrill(txs.slice(0, 1), known).figure).toEqual({ text: '1 transaction' })
  })
})
