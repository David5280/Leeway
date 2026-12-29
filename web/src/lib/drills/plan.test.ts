import { describe, expect, it } from 'vitest'
import type { NetWorth } from '../../api/client'
import { cashFlow, STREAMING } from '../../test/planning'
import { mathSentence } from '../drill'
import { money as formatMoney } from '../money'
import { cashFlowDrill, merchantsDrill, netWorthDrill } from './plan'
import { worthPoint } from '../../test/worth'

/** Whole dollars, as the app shows amounts in drill-downs. */
const money = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' })
const said = (drill: { math: Parameters<typeof mathSentence>[0] }) =>
  mathSentence(drill.math, money)
const date = (iso: string) => `on ${iso}`

describe('cashFlowDrill', () => {
  it('takes the bills due before payday from checking, leaving what is safe to spend', () => {
    const drill = cashFlowDrill(cashFlow(), date)
    expect(said(drill)).toBe(
      'Safe to spend $1,440 = In checking $1,500 minus bills due before payday $60',
    )
    expect(drill.subtitle).toBe('Payday on 2026-11-27')
    expect(drill.figure).toEqual({ cents: 144000 })
    expect(drill.math.note).toBe(
      'Day-to-day spending until payday comes out of this. Savings is not counted.',
    )
    expect(drill.items!.rows).toEqual([
      {
        key: 'bill-phone-2026-11-20',
        label: 'Phone',
        detail: 'Due on 2026-11-20',
        value: { cents: 6000 },
        to: '/spending/bills',
      },
    ])
    expect(drill.more).toEqual({ to: '/plan', label: 'Open Plan' })
  })

  it('says by how much the cash falls short, in red, and names an overdue bill', () => {
    const late = { billId: 'r', name: 'Rent', dueDate: '2026-11-01', amountCents: 9000 }
    const drill = cashFlowDrill(
      cashFlow({
        cashCents: 5000,
        billsDue: [{ ...late, overdue: true }],
        billsDueCents: 9000,
        safeCents: 0,
        shortfallCents: 4000,
      }),
      date,
    )
    expect(drill.math.result).toEqual({
      label: 'Short by',
      value: { cents: 4000, tone: 'problem' },
    })
    expect(drill.figure).toEqual({ cents: 4000, tone: 'problem' })
    expect(drill.math.note).toBe('The bills due before payday come to more than checking holds.')
    expect(drill.items!.rows[0]!.detail).toBe('No payment found yet')
  })

  it('takes out an overdraft, and says when payday is an estimate or the period end', () => {
    const overdrawn = cashFlowDrill(
      cashFlow({ overdraftCents: 10_000, safeCents: 134_000, paydayEstimate: true }),
      date,
    )
    expect(said(overdrawn)).toBe(
      'Safe to spend $1,340 = In checking $1,500 minus bills due before payday $60 minus to bring an overdraft back to zero $100',
    )
    expect(overdrawn.subtitle).toBe(
      'Payday about on 2026-11-27, a best guess until more paychecks come',
    )
    const end = cashFlowDrill(cashFlow({ paydaySource: 'period_end' }), date)
    expect(end.subtitle).toBe('To on 2026-11-27, when the budget period ends')
  })

  it('says a shortfall against a guessed payday may be, in amber, not red', () => {
    const drill = cashFlowDrill(
      cashFlow({ cashCents: 5000, billsDueCents: 9000, safeCents: 0, shortfallCents: 4000 }),
      date,
    )
    expect(drill.figure).toEqual({ cents: 4000, tone: 'problem' })
    const guess = cashFlowDrill(
      cashFlow({
        cashCents: 5000,
        billsDueCents: 9000,
        safeCents: 0,
        shortfallCents: 4000,
        paydayEstimate: true,
      }),
      date,
    )
    expect(guess.figure).toEqual({ cents: 4000, tone: 'warn' })
    expect(guess.math.result.value).toEqual({ cents: 4000, tone: 'warn' })
    expect(guess.math.note).toBe(
      'The bills due before payday may come to more than checking holds.',
    )
  })

  it('says an overdraft alone is what falls short, with no bills due', () => {
    const drill = cashFlowDrill(
      cashFlow({
        cashCents: 0,
        billsDue: [],
        billsDueCents: 0,
        overdraftCents: 2500,
        safeCents: 0,
        shortfallCents: 2500,
      }),
      date,
    )
    expect(drill.math.note).toBe('An overdrawn account needs this much to get back to zero.')
    const both = cashFlowDrill(
      cashFlow({ cashCents: 0, overdraftCents: 2500, safeCents: 0, shortfallCents: 8500 }),
      date,
    )
    expect(both.math.note).toBe(
      'The bills and the overdraft due before payday come to more than checking holds.',
    )
  })

  it('says what is not known with no checking balance, never $0', () => {
    const drill = cashFlowDrill(cashFlow({ cashKnown: false, cashCents: 0, safeCents: 0 }), date)
    expect(drill.figure).toEqual({ text: 'Not known yet' })
    expect(said(drill)).toBe(
      'Safe to spend Not known yet = In checking Not known yet minus bills due before payday $60',
    )
    expect(drill.math.note).toBe(
      "Checking's balance isn't known yet, so what is safe to spend isn't either.",
    )
  })

  it('takes out what the plan holds for cards, savings and later bills, so the math adds up', () => {
    const hold = { kind: 'debt' as const, label: 'Visa', accountId: 'visa', amountCents: 40000 }
    const drill = cashFlowDrill(
      cashFlow({ planHeld: [hold], planHeldCents: 40000, safeCents: 104000 }),
      date,
    )
    expect(said(drill)).toBe(
      'Safe to spend $1,040 = In checking $1,500 minus bills due before payday $60 minus your plan holds for cards, savings and later bills $400',
    )
  })

  it('takes out what was put on cards since payday, and says when that is more than checking has', () => {
    const fits = cashFlowDrill(cashFlow({ cardChargesCents: 50_000, safeCents: 94_000 }), date)
    expect(said(fits)).toBe(
      'Safe to spend $940 = In checking $1,500 minus bills due before payday $60 minus still owed on card charges since on 2026-11-06 $500',
    )
    const past = cashFlowDrill(
      cashFlow({ cardChargesCents: 200_000, safeCents: 0, uncoveredCents: 56_000 }),
      date,
    )
    expect(said(past)).toBe(
      'Short by $560 = In checking $1,500 minus bills due before payday $60 minus still owed on card charges since on 2026-11-06 $2,000',
    )
    expect(past.math.note).toBe(
      'Nothing is safe to spend until payday: all of checking is already spoken for.',
    )
  })

  it('takes out the bills that still go on cards, and lists each with its card', () => {
    const drill = cashFlowDrill(
      cashFlow({ cardBills: [STREAMING], cardBillsCents: 1600, safeCents: 142_400 }),
      date,
    )
    expect(said(drill)).toBe(
      'Safe to spend $1,424 = In checking $1,500 minus bills due before payday $60 minus bills that still go on your cards $16',
    )
    expect(drill.items!.rows.map(({ label, detail }) => [label, detail])).toEqual([
      ['Streaming', 'Due on 2026-11-18, on Acme Card'],
      ['Phone', 'Due on 2026-11-20'],
    ])
  })

  it('leaves card charges out of the math while the bills alone fall short', () => {
    const drill = cashFlowDrill(
      cashFlow({
        cashCents: 5000,
        safeCents: 0,
        shortfallCents: 1000,
        cardChargesCents: 20_000,
        uncoveredCents: 21_000,
      }),
      date,
    )
    expect(said(drill)).toBe('Short by $10 = In checking $50 minus bills due before payday $60')
  })

  it('calls a card payment what it is, beside the bills', () => {
    const card = { billId: null, accountId: 'acct-card', name: 'Visa payment' }
    const flow = cashFlow()
    const drill = cashFlowDrill(
      cashFlow({
        billsDue: [
          ...flow.billsDue,
          { ...card, dueDate: '2026-11-25', amountCents: 4000, overdue: false },
        ],
        billsDueCents: 10000,
        safeCents: 140000,
      }),
      date,
    )
    expect(said(drill)).toBe(
      'Safe to spend $1,400 = In checking $1,500 minus bills and card payments due before payday $100',
    )
    expect(drill.items!.title).toBe('Bills and card payments due before payday')
    expect(drill.items!.rows[1]).toMatchObject({ label: 'Visa payment', to: '/accounts/acct-card' })
  })

  it('lists no bills when none are due', () => {
    const drill = cashFlowDrill(cashFlow({ daysUntilPayday: 0, billsDue: [] }), date)
    expect(drill.items).toBeUndefined()
  })
})

describe('netWorthDrill', () => {
  const worth: NetWorth = {
    assetsCents: 900000,
    liabilitiesCents: 200000,
    netWorthCents: 700000,
    history: [worthPoint('2026-01-01', 500000), worthPoint('2026-11-17', 700000)],
    historyStart: '2026-01-01',
    estimatedBefore: null,
    leftOut: [],
  }

  it('takes what is owed from what is owned, with the year as its trend', () => {
    const drill = netWorthDrill(worth)
    expect(said(drill)).toBe('Net worth $7,000 = What you own $9,000 minus what you owe $2,000')
    expect(drill.trend!.points).toEqual([
      { date: '2026-01-01', cents: 500000 },
      { date: '2026-11-17', cents: 700000 },
    ])
    expect(drill.more).toEqual({ to: '/wealth', label: 'Open net worth' })
  })

  it('reads a negative net worth in red, with no trend from one day', () => {
    const drill = netWorthDrill({
      ...worth,
      netWorthCents: -5000,
      history: [worthPoint('2026-11-17', -5000)],
    })
    expect(drill.figure).toEqual({ cents: -5000, tone: 'problem' })
    expect(drill.math.result.value).toEqual({ cents: -5000, tone: 'problem' })
    expect(drill.trend).toBeUndefined()
  })
})

describe('merchantsDrill', () => {
  const spent = (merchant: string, spentCents: number, count = 1) => ({
    merchant,
    spentCents,
    count,
  })

  it('names the four biggest and counts the ones it lists besides, or names all of five', () => {
    const drill = merchantsDrill([
      spent('Costco', 10000, 3),
      spent('Sweet Cow', 2500, 2),
      spent('Target', 2000),
      spent('Shell', 1500),
      spent('Arcade', 500),
      spent('Bakery', 300),
    ])
    expect(said(drill)).toBe(
      'Spent at these merchants $168 = Costco $100 plus Sweet Cow $25 plus Target $20 plus Shell $15 plus the 2 more listed below $8',
    )
    const five = ['A', 'B', 'C', 'D', 'E'].map((name) => spent(name, 100))
    expect(said(merchantsDrill(five))).toMatch(/plus D \$1 plus E \$1$/)
    expect(drill.figure).toEqual({ cents: 16800 })
    expect(drill.items!.rows.slice(0, 2).map((row) => row.detail)).toEqual([
      '3 charges',
      '2 charges',
    ])
    expect(drill.items!.rows[2]!.detail).toBe('1 charge')
    expect(drill.more).toEqual({ to: '/spending/activity', label: 'See the transactions' })
  })

  it('has no rest term with four or fewer, and says when nothing was spent', () => {
    expect(merchantsDrill([spent('Costco', 10000)]).math.terms).toHaveLength(1)
    const none = merchantsDrill([])
    expect(said(none)).toBe('Spent at these merchants $0 = No spending yet $0')
    expect(none.items).toBeUndefined()
  })
})
