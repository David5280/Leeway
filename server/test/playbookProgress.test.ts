// Following the paycheck split: what went toward each line since payday, and
// which steps are done. Every name and amount is made up.

import { describe, expect, it } from 'vitest'
import { paycheckJobs } from '../src/domain/playbook/jobs.js'
import { billKey, trackSplit, type ProgressFacts } from '../src/domain/playbook/progress.js'
import { SPLIT_VERSION, type PaycheckSplit, type SplitLine } from '../src/domain/playbook/split.js'
import { CHOICE } from './fixtures/split.js'

const PERIOD = { periodStart: '2026-11-13', nextPayday: '2026-11-27' }

/** A line of the given kind with nothing but its amount set. */
const line = (kind: SplitLine['kind'], amountCents: number, fields: Partial<SplitLine> = {}) =>
  ({
    kind,
    label: kind,
    amountCents,
    reason: '',
    accountId: null,
    goalId: null,
    dueDate: null,
    minimumCents: 0,
    interestSavedCents: 0,
    interestCents: 0,
    ...fields,
  }) satisfies SplitLine

const SPLIT: PaycheckSplit = {
  version: SPLIT_VERSION,
  ...CHOICE,
  paycheckCents: 300_000,
  carriedCents: 0,
  shortCents: 0,
  funCategoryIds: ['cat-dining'],
  lines: [
    line('bill', 20_000, { label: 'Phone', dueDate: '2026-11-18' }),
    line('debt', 50_000, { label: 'Acme Card', accountId: 'card-a', minimumCents: 4_000 }),
    line('essentials', 100_000),
    line('fun', 50_000),
    line('set_aside', 10_000),
    line('emergency_fund', 40_000),
    line('goal', 20_000),
    line('savings', 10_000),
  ],
}

const NOTHING: ProgressFacts = {
  paidBills: new Set(),
  paidByAccount: new Map(),
  savedCents: 0,
  spentCents: 0,
  funSpentCents: 0,
}

/** Each line as [kind, doneCents, done]. */
const progress = (facts: Partial<ProgressFacts>) =>
  trackSplit(SPLIT, PERIOD, { ...NOTHING, ...facts }).lines.map((one) => [
    one.kind,
    one.doneCents,
    one.done,
  ])

describe('trackSplit', () => {
  it('shows nothing done before anything happens, and keeps the period', () => {
    const tracked = trackSplit(SPLIT, PERIOD, NOTHING)
    expect(tracked).toMatchObject({ ...PERIOD, paycheckCents: 300_000, shortCents: 0 })
    expect(tracked.lines.every((one) => one.doneCents === 0 && !one.done)).toBe(true)
  })

  it('checks off a bill the plan sees paid for its due date', () => {
    expect(progress({ paidBills: new Set([billKey('Phone', '2026-11-18')]) })[0]).toEqual([
      'bill',
      20_000,
      true,
    ])
    expect(progress({ paidBills: new Set([billKey('Phone', '2026-12-18')]) })[0]).toEqual([
      'bill',
      0,
      false,
    ])
  })

  it('counts payments into a card, done once they reach its amount', () => {
    const paid = (cents: number) => progress({ paidByAccount: new Map([['card-a', cents]]) })[1]
    expect(paid(4_000)).toEqual(['debt', 4_000, false])
    expect(paid(50_000)).toEqual(['debt', 50_000, true])
    expect(paid(60_000)).toEqual(['debt', 60_000, true])
  })

  it('shows essentials and fun money spent so far, never as done', () => {
    const spent = progress({ spentCents: 200_000, funSpentCents: 30_000 })
    expect(spent.slice(2, 4)).toEqual([
      ['essentials', 170_000, false],
      ['fun', 30_000, false],
    ])
    const refunded = progress({ spentCents: -500, funSpentCents: -100 })
    expect(refunded.slice(2, 4)).toEqual([
      ['essentials', 0, false],
      ['fun', 0, false],
    ])
  })

  it('shares money put away over the saving lines, in order', () => {
    expect(progress({ savedCents: 60_000 }).slice(4)).toEqual([
      ['set_aside', 10_000, true],
      ['emergency_fund', 40_000, true],
      ['goal', 10_000, false],
      ['savings', 0, false],
    ])
    expect(
      progress({ savedCents: 500_000 })
        .slice(4)
        .every(([, , done]) => done),
    ).toBe(true)
    expect(
      progress({ savedCents: -100 })
        .slice(4)
        .every(([, cents]) => cents === 0),
    ).toBe(true)
  })

  it('counts money kept for a later paycheck as in place, with no step to check off', () => {
    const split = { ...SPLIT, lines: [line('bill', 20_000), line('next_bills', 30_000)] }
    const { lines } = trackSplit(split, PERIOD, NOTHING)
    expect(lines[1]).toMatchObject({ kind: 'next_bills', doneCents: 0, done: false })
    const plan = { billsCents: 0, setAsideCents: 0, everydayCents: null }
    expect(paycheckJobs({ lines }, plan)[0]).toEqual({
      kind: 'bills',
      cents: 50_000,
      doneCents: 30_000,
    })
  })

  it('never checks off a line that asks for nothing, or a debt line with no account', () => {
    const odd: PaycheckSplit = {
      ...SPLIT,
      lines: [line('savings', 0), line('debt', 5_000, { accountId: null })],
    }
    const lines = trackSplit(odd, PERIOD, { ...NOTHING, savedCents: 100 }).lines
    expect(lines.map((one) => [one.doneCents, one.done])).toEqual([
      [0, false],
      [0, false],
    ])
  })
})

describe('billKey', () => {
  it('tells bills apart by label and due date, with or without a date', () => {
    expect(billKey('Rent', '2026-12-01')).not.toBe(billKey('Rent', '2026-11-01'))
    expect(billKey('Rent', null)).toBe('Rent|')
  })
})
