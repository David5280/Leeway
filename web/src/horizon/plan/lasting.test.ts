import { describe, expect, it } from 'vitest'
import { essentials, fundChoice, offerView } from '../../test/emergency'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import { bill } from '../../test/planning'
import type { Horizon } from '../outcome'
import { between, lasting, noPay } from './lasting'

type Ahead = NonNullable<Horizon['ahead']>

/** A month of $5,000 lived on and $400 of card minimums, with $1,000 going to the cards today. */
function ahead(changes: Partial<Ahead> = {}): Ahead {
  const example = exampleHorizon().ahead!
  const [first] = example.facts.debts
  return {
    ...example,
    facts: {
      ...example.facts,
      debts: [{ ...first!, minimumCents: 40_000 }],
      goals: example.facts.goals.map((one) => ({ ...one, remainingCents: 1_150_000 })),
    },
    choice: { ...example.choice, toCardsCents: 100_000 },
    plan: { ...example.plan, doneIn: { cards: 6, fund: 14 } },
    usual: usualLeaving(80_000),
    ...changes,
  }
}

/** $6,000 in checking and $500 saved, on $2,000 of essentials in rent and groceries. */
const fund = offerView({
  essentials: essentials({ cents: 200_000, categoryIds: ['cat-rent'] }),
  accounts: [
    fundChoice({ id: 'saved', name: 'Rainy Day', balanceCents: 50_000 }),
    fundChoice({ id: 'check', name: 'Everyday', balanceCents: 600_000 }),
    fundChoice({ id: 'over', name: 'Old', balanceCents: -5_000 }),
    fundChoice({ id: 'new', name: 'New', balanceCents: null }),
  ],
})

const BILLS = [
  bill({ name: 'Rent', amountCents: 90_000, anchorDate: '2026-12-01', categoryId: 'cat-rent' }),
  bill({ name: 'Loan', amountCents: 60_000, anchorDate: '2026-12-01' }),
  bill({ name: 'TV', amountCents: 2_000, anchorDate: '2026-12-01', kind: 'subscription' }),
]

describe('noPay', () => {
  it('counts essentials, the bills they leave out and the minimums, on what there is now', () => {
    const read = noPay(ahead(), fund, BILLS)!
    // $2,000 of essentials, the $600 loan they leave out, and $400 of minimums.
    expect(read.leastCents).toBe(300_000)
    expect(read.standings[0]).toEqual({
      ...{ at: 'now', cents: 650_000 },
      // $6,500 over $5,400 a month, then over $3,000.
      ...{ usualDays: 36, leastDays: 65 },
    })
  })

  it('goes on to what is left once the cards are paid today, then to a full fund and no cards', () => {
    const { standings, fullIn } = noPay(ahead(), fund, BILLS)!
    expect(standings.map(({ at, cents }) => [at, cents])).toEqual([
      ['now', 650_000],
      ['paid', 550_000],
      // $500 saved and $11,500 to go, over $2,600 a month with no minimums.
      ['full', 1_200_000],
    ])
    expect(standings[2]!.leastDays).toBe(140)
    expect(fullIn).toBe(14)
  })

  it('keeps the minimums in the last when the cards take longer than the fund', () => {
    const slow = ahead({ plan: { ...ahead().plan, doneIn: { cards: null, fund: 14 } } })
    expect(noPay(slow, fund, BILLS)!.standings[2]!.leastDays).toBe(121)
  })

  it('leaves out what does not happen: nothing to pay today, or a fund never filled', () => {
    const still = ahead({
      choice: { ...ahead().choice, toCardsCents: 0 },
      plan: { ...ahead().plan, doneIn: { cards: 6, fund: null } },
    })
    expect(noPay(still, fund, BILLS)!.standings.map((one) => one.at)).toEqual(['now'])
  })

  it('never says living as usual outlasts the musts', () => {
    const dear = offerView({ ...fund, essentials: essentials({ cents: 900_000 }) })
    const [now] = noPay(ahead(), dear, [])!.standings
    expect(now!.usualDays).toBe(now!.leastDays)
  })

  it('adds no bill to essentials sized by the bills themselves', () => {
    const byBills = offerView({
      ...fund,
      essentials: essentials({ cents: 200_000, from: 'bills', categoryIds: null }),
    })
    expect(noPay(ahead(), byBills, BILLS)!.leastCents).toBe(240_000)
  })

  it('is null with no cash, no essentials or no usual month', () => {
    expect(noPay(ahead(), offerView({ ...fund, accounts: [] }), BILLS)).toBeNull()
    expect(noPay(ahead(), offerView({ ...fund, essentials: null }), BILLS)).toBeNull()
    expect(noPay(ahead(), null, BILLS)).toBeNull()
    expect(noPay(ahead({ usual: null }), fund, BILLS)).toBeNull()
  })
})

describe('lasting', () => {
  it.each([
    [1, '1 day'],
    [13, '13 days'],
    [14, '2 weeks'],
    [74, '10 weeks'],
    [75, '2 months'],
    [140, '4 months'],
  ])('says %i days as %s', (days, words) => expect(lasting(days)).toBe(words))
})

describe('between', () => {
  it('names the unit once when both share it, and one time alone when they are the same', () => {
    expect(between(21, 50)).toBe('3 to 7 weeks')
    expect(between(36, 80)).toBe('5 weeks to 2 months')
    expect(between(21, 22)).toBe('3 weeks')
  })
})
