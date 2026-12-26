// What net worth is made of (makeup.ts): each side by kind of account, every
// balance on the side it falls, and the line that says what it comes to.

import { describe, expect, it } from 'vitest'
import { account } from '../../test/fake'
import { makeupInsight, wealthMakeup, type Makeup } from './makeup'

let next = 0
/** An account of `subtype` and `type` holding `dollars`, as a bank would send it. */
const held = (subtype: string, dollars: number | null, type = 'depository', fields = {}) =>
  account({
    id: `account-${++next}`,
    name: subtype,
    type: type as 'depository',
    subtype,
    balanceCents: dollars === null ? null : dollars * 100,
    ...fields,
  })

const parts = (side: Makeup['own']) => side.map((one) => [one.label, one.cents, one.part])

describe('wealthMakeup', () => {
  it('counts the owner’s share of a home owned with someone else, as net worth does', () => {
    const cabin = held('home', 100_000, 'property', { ownedPercent: 25 })
    expect(wealthMakeup([cabin]).ownCents).toBe(2_500_000)
  })

  it('puts each kind on its side, biggest first, as shares of that side', () => {
    const makeup = wealthMakeup([
      held('checking', 1000),
      held('savings', 3000),
      held('checking', 1000),
      held('credit card', 400, 'credit'),
      held('mortgage', 1600, 'loan'),
    ])
    expect(parts(makeup.own)).toEqual([
      ['Savings', 300000, 0.6],
      ['Checking', 200000, 0.4],
    ])
    expect(parts(makeup.owe)).toEqual([
      ['Loans', 160000, 0.8],
      ['Credit cards', 40000, 0.2],
    ])
    expect([makeup.ownCents, makeup.oweCents]).toEqual([500000, 200000])
  })

  it('counts a card paid past zero as held, and an overdrawn account as owed', () => {
    const makeup = wealthMakeup([held('credit card', -50, 'credit'), held('checking', -20)])
    expect(parts(makeup.own)).toEqual([['Credit cards', 5000, 1]])
    expect(parts(makeup.owe)).toEqual([['Checking', 2000, 1]])
  })

  it('leaves out what net worth leaves out: hidden, no longer shared, or no balance', () => {
    const makeup = wealthMakeup([
      held('savings', 900, 'depository', { hidden: true }),
      held('savings', 900, 'depository', { unsharedAt: '2026-11-01T00:00:00Z' }),
      held('savings', null),
      held('checking', 0),
    ])
    expect(makeup).toEqual({ own: [], owe: [], ownCents: 0, oweCents: 0 })
  })

  it('names every kind there is, a pension and investing included', () => {
    const makeup = wealthMakeup([
      held('pension', 200, 'investment'),
      held('brokerage', 100, 'investment'),
    ])
    expect(makeup.own.map((one) => one.label)).toEqual(['Pensions', 'Investing'])
  })

  it('names a home and a vehicle entered by hand on their own, and the rest as other', () => {
    const makeup = wealthMakeup([
      held('home', 300000, 'property'),
      held('vehicle', 20000, 'property'),
      held('other', 500, 'property', { kind: 'other' }),
    ])
    expect(parts(makeup.own).map(([label]) => label)).toEqual(['Home', 'Vehicles', 'Other'])
  })

  it('gives each kind one color on either side', () => {
    const makeup = wealthMakeup([held('checking', 10), held('checking', -5)])
    expect(makeup.own[0]!.color).toBe(makeup.owe[0]!.color)
  })
})

describe('makeupInsight', () => {
  const insight = (...accounts: Parameters<typeof wealthMakeup>[0]) =>
    makeupInsight(wealthMakeup(accounts))

  it('names where most is held, and what the debts come to against it', () => {
    expect(insight(held('savings', 750), held('checking', 250), held('card', 100, 'credit'))).toBe(
      '75% of what you own is in savings. What you owe comes to 10% of it.',
    )
  })

  it('words the biggest part so it reads for any kind', () => {
    expect(insight(held('home', 900, 'property'), held('checking', 100))).toBe(
      '90% of what you own is in your home. You owe nothing on cards or loans.',
    )
  })

  it('says when debts outweigh what is owned, or barely register', () => {
    expect(insight(held('checking', 100), held('loan', 250, 'loan'))).toBe(
      '100% of what you own is in checking. What you owe comes to 250% of it.',
    )
    expect(insight(held('savings', 100000), held('card', 1, 'credit'))).toBe(
      '100% of what you own is in savings. What you owe comes to <1% of it.',
    )
  })

  it('says when nothing is owed, or nothing is held', () => {
    expect(insight(held('checking', 100))).toBe(
      '100% of what you own is in checking. You owe nothing on cards or loans.',
    )
    expect(insight(held('card', 100, 'credit'))).toBe(
      'You own nothing on record yet. Everything on record is owed.',
    )
  })
})
