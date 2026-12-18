// The words for the paycheck's move to savings: where it goes, and when it
// is $0, why and when that changes.

import { describe, expect, it } from 'vitest'
import { offerView, RAINY, fundChoice } from '../../../test/emergency'
import { fundPercent, heldWords, homeWords, savingsHome, type ToSavings } from './toSavingsText'

const money = (cents: number) => `$${(cents / 100).toLocaleString('en-US')}`

const HELD: ToSavings = { cents: 0, doneCents: 0, heldBy: 'cards', firstCard: null }
const CARD = { accountId: 'card-a', name: 'Acme Card', interestCents: 4_000 }

describe('savingsHome', () => {
  it("goes to the fund's counted accounts, by name", () => {
    const second = fundChoice({ id: 'acct-two', name: 'Vacation' })
    const third = fundChoice({ id: 'acct-three', name: 'House' })
    const home = savingsHome(offerView({ accounts: [RAINY, second, third] }))
    expect(home).toEqual({ kind: 'accounts', names: ['Rainy Day', 'Vacation', 'House'] })
    expect(homeWords(home)).toBe('Move it to Rainy Day, Vacation and House.')
  })

  it('adds it by hand to a fund kept by hand', () => {
    const home = savingsHome(offerView({ counts: 'hand', accounts: [] }))
    expect(homeWords(home)).toBe('Add it to the emergency fund you keep by hand.')
  })

  it('asks for a savings account when nothing counts, or there is no fund to read', () => {
    const uncounted = offerView({ accounts: [{ ...RAINY, counted: false }] })
    expect(savingsHome(uncounted)).toEqual({ kind: 'link' })
    expect(savingsHome(null)).toEqual({ kind: 'link' })
    expect(homeWords({ kind: 'link' })).toBe(
      'Link a savings account to keep it apart from spending money.',
    )
  })
})

describe('heldWords', () => {
  it('names the first card, what it costs and when savings starts', () => {
    expect(heldWords({ ...HELD, firstCard: CARD }, money, 'Mar 2027')).toBe(
      "Your plan pays cards first, starting with Acme Card, which costs about $40 a month in interest. Savings starts once they're paid off, about Mar 2027.",
    )
  })

  it('leaves out a cost of nothing and a date not known', () => {
    const free = { ...CARD, interestCents: 0 }
    expect(heldWords({ ...HELD, firstCard: free }, money, null)).toBe(
      'Your plan pays cards first, starting with Acme Card.',
    )
  })

  it('says when the musts need it all, or bills and spending take it', () => {
    expect(heldWords({ ...HELD, heldBy: 'short' }, money, null)).toBe(
      'Bills, minimums and essentials need all of this paycheck and more.',
    )
    expect(heldWords({ ...HELD, heldBy: 'spending' }, money, null)).toBe(
      'Bills, cards and spending money take all of this paycheck.',
    )
    expect(heldWords({ ...HELD, heldBy: null }, money, null)).toBe('')
  })
})

describe('fundPercent', () => {
  it('is how full the fund is, never past full, and 0 without a target', () => {
    expect(fundPercent({ savedCents: 50_000, targetCents: 200_000 })).toBe(25)
    expect(fundPercent({ savedCents: 300_000, targetCents: 200_000 })).toBe(100)
    expect(fundPercent({ savedCents: 50_000, targetCents: 0 })).toBe(0)
  })
})
