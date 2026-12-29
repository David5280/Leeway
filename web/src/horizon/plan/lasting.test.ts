import { describe, expect, it } from 'vitest'
import { essentials, offerView } from '../../test/emergency'
import { account } from '../../test/fake'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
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

/** $2,000 of essentials, and a $600 loan they leave out. */
const fund = offerView({ essentials: essentials({ cents: 200_000, otherBillsCents: 60_000 }) })

/** $6,000 in checking and $500 saved; the others hold nothing to live on. */
const ACCOUNTS = [
  account({ id: 'saved', name: 'Rainy Day', subtype: 'savings', balanceCents: 50_000 }),
  account({ id: 'check', name: 'Everyday', subtype: 'checking', balanceCents: 600_000 }),
  account({ id: 'over', name: 'Old', subtype: 'checking', balanceCents: -5_000 }),
  account({ id: 'new', name: 'New', subtype: 'checking', balanceCents: null }),
  account({ id: 'hidden', name: 'Hidden', balanceCents: 70_000, hidden: true }),
  account({ id: 'ira', name: 'IRA', type: 'investment', subtype: 'ira', balanceCents: 900_000 }),
]

describe('noPay', () => {
  it('counts essentials, the bills they leave out and the minimums, on what there is now', () => {
    const read = noPay(ahead(), fund, ACCOUNTS)!
    // $2,000 of essentials, the $600 loan they leave out, and $400 of minimums.
    expect(read.leastCents).toBe(300_000)
    expect(read.standings[0]).toEqual({
      ...{ at: 'now', cents: 650_000 },
      // $6,500 over $5,400 a month, then over $3,000.
      ...{ usualDays: 36, leastDays: 65 },
    })
  })

  it('goes on to what is left once the cards are paid today, then to a full fund and no cards', () => {
    const { standings, fullIn } = noPay(ahead(), fund, ACCOUNTS)!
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
    expect(noPay(slow, fund, ACCOUNTS)!.standings[2]!.leastDays).toBe(121)
  })

  it('leaves out what does not happen: nothing to pay today, or a fund never filled', () => {
    const still = ahead({
      choice: { ...ahead().choice, toCardsCents: 0 },
      plan: { ...ahead().plan, doneIn: { cards: 6, fund: null } },
    })
    expect(noPay(still, fund, ACCOUNTS)!.standings.map((one) => one.at)).toEqual(['now'])
  })

  it('never says living as usual outlasts the musts', () => {
    const dear = offerView({ ...fund, essentials: essentials({ cents: 900_000 }) })
    const [now] = noPay(ahead(), dear, ACCOUNTS)!.standings
    expect(now!.usualDays).toBe(now!.leastDays)
  })

  it('leaves out money on its way out of checking, which is spent already', () => {
    const leaving = ACCOUNTS.map((one) =>
      one.id === 'check' ? { ...one, leavingCents: 200_000 } : one,
    )
    expect(noPay(ahead(), fund, leaving)!.standings[0]!.cents).toBe(450_000)
  })

  it('is null with no cash, no essentials or no usual month', () => {
    expect(noPay(ahead(), fund, [])).toBeNull()
    expect(noPay(ahead(), offerView({ ...fund, essentials: null }), ACCOUNTS)).toBeNull()
    expect(noPay(ahead(), null, ACCOUNTS)).toBeNull()
    expect(noPay(ahead({ usual: null }), fund, ACCOUNTS)).toBeNull()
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
