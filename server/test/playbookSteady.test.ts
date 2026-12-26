// What a paycheck pays for in an ordinary month (playbook/steady.ts).

import { describe, expect, it } from 'vitest'
import type { Bill } from '../src/domain/bills.js'
import type { Category } from '../src/domain/categories.js'
import type { SplitFacts } from '../src/domain/playbook/split.js'
import { steadyPaycheck } from '../src/domain/playbook/steady.js'
import { steadyBillsOf } from '../src/domain/playbook/steadyBills.js'
import { outlookFree } from '../src/domain/savings/moneyPlan.js'
import { BASE, CARD } from './fixtures/split.js'

const RENT = { monthlyCents: 120_000 }
/** Two paychecks a month, so each pays $600 of it. */
const INPUTS = {
  bills: { fromCash: [RENT], onCards: [] as { monthlyCents: number }[] },
  payCadence: 'semimonth' as const,
  today: '2026-11-17',
}

const freeIn = (facts: SplitFacts, inputs = INPUTS) =>
  outlookFree(steadyPaycheck(facts, inputs), facts.debts)

describe('steadyBillsOf', () => {
  const bill = (name: string, accountId: string | null, categoryId: string | null) =>
    ({ name, accountId, categoryId, monthlyCents: 1_000 }) as Bill
  const category = (id: string, budgetCents: number | null) =>
    ({ id, budgetCents, kind: 'expense', trackPace: true }) as Category
  const accounts = [
    { id: 'checking', kind: 'checking' as const },
    { id: 'card', kind: 'credit_card' as const },
  ]
  const categories = [category('food', 20_000), category('insurance', null)]

  it('leaves out only the ones a card and a budget both hold', () => {
    const bills = [
      bill('Rent', 'checking', 'food'),
      bill('New', null, 'insurance'),
      bill('Meal kit', 'card', 'food'),
      bill('Insurance', 'card', 'insurance'),
      bill('Unfiled', 'card', null),
    ]
    const { fromCash, onCards } = steadyBillsOf(bills, accounts, categories)
    expect(fromCash.map((one) => one.name)).toEqual(['Rent', 'New'])
    expect(onCards.map((one) => one.name)).toEqual(['Insurance', 'Unfiled'])
  })
})

describe('steadyPaycheck', () => {
  it('leaves the same whichever bills fall in the pay period', () => {
    const rentDue = { ...BASE, bills: [{ name: 'Rent', amountCents: 120_000, dueDate: null }] }
    const none = { ...BASE, bills: [] }
    expect(freeIn(rentDue)).toBe(40_000)
    expect(freeIn(none)).toBe(40_000)
  })

  it('leaves out the cash carried in, which comes once', () => {
    expect(freeIn({ ...BASE, carriedCents: 90_000 })).toBe(40_000)
  })

  it('keeps an even share of a minimum on a card that is free of interest, due now or not', () => {
    // $48 a month is $24 of each paycheck.
    const promotion = { ...CARD, paydownCents: 0, minimumCents: 4_800 }
    const dueNow = { ...BASE, debts: [{ ...promotion, minimumDueCents: 4_800 }] }
    const later = { ...BASE, debts: [{ ...promotion, minimumDueCents: 0 }] }
    expect(freeIn(dueNow)).toBe(37_600)
    expect(freeIn(later)).toBe(37_600)
  })

  it('counts a card’s bill that no budget holds with everyday spending', () => {
    // $100 a month is $50 of each paycheck.
    const bills = { ...INPUTS.bills, onCards: [{ monthlyCents: 10_000 }] }
    expect(freeIn(BASE, { ...INPUTS, bills })).toBe(35_000)
    const { lines } = steadyPaycheck(BASE, { ...INPUTS, bills })
    expect(lines.find((line) => line.kind === 'essentials')).toMatchObject({ amountCents: 205_000 })
  })

  it('says how far a month falls short when the bills outrun the pay', () => {
    const { shortCents, lines } = steadyPaycheck(BASE, {
      ...INPUTS,
      bills: { fromCash: [{ monthlyCents: 300_000 }], onCards: [] },
    })
    expect(shortCents).toBe(50_000)
    expect(outlookFree({ lines }, [])).toBe(0)
  })

  it('takes fun money to meet a debt free date, by what an ordinary month allows', () => {
    const facts = {
      ...BASE,
      debts: [CARD],
      spending: { ...BASE.spending, funCents: 40_000, fromBudgets: true },
    }
    const funOf = (debtFreeBy: string | null) =>
      steadyPaycheck({ ...facts, debtFreeBy }, INPUTS).lines.find((line) => line.kind === 'fun')!
        .amountCents
    expect(funOf('2026-12-31')).toBeLessThan(funOf(null))
  })
})
