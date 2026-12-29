// What a paycheck pays for in an ordinary month (playbook/steady.ts).

import { describe, expect, it } from 'vitest'
import type { SplitFacts } from '../src/domain/playbook/split.js'
import { steadyPaycheck } from '../src/domain/playbook/steady.js'
import { outlookFree } from '../src/domain/savings/moneyPlan.js'
import { BASE, CARD } from './fixtures/split.js'

const RENT = { monthlyCents: 120_000 }
/** Two paychecks a month, so each pays $600 of it. */
const INPUTS = {
  bills: [RENT],
  payCadence: 'semimonth' as const,
  today: '2026-11-17',
}

const freeIn = (facts: SplitFacts, inputs = INPUTS) =>
  outlookFree(steadyPaycheck(facts, inputs), facts.debts)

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

  it('gives every bill its even share, whatever pays it', () => {
    // $100 a month is $50 of each paycheck.
    const bills = [RENT, { monthlyCents: 10_000 }]
    expect(freeIn(BASE, { ...INPUTS, bills })).toBe(35_000)
    const { lines } = steadyPaycheck(BASE, { ...INPUTS, bills })
    expect(lines.find((line) => line.kind === 'bill')).toMatchObject({ amountCents: 65_000 })
  })

  it('says how far a month falls short when the bills outrun the pay', () => {
    const { shortCents, lines } = steadyPaycheck(BASE, {
      ...INPUTS,
      bills: [{ monthlyCents: 300_000 }],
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
