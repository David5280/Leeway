import { describe, expect, it } from 'vitest'
import {
  endingsOf,
  readsLikeLoan,
  spendingIn,
  type Ending,
} from '../src/domain/retirement/endings.js'
import { billOf } from './fixtures/playbook.js'

const TODAY = '2026-11-17'

describe('endingsOf', () => {
  it('holds the bills with a last payment, soonest first, with the months until it is made', () => {
    const bills = [
      billOf({ id: 'house', lastDueOn: '2030-01-25' }),
      billOf({ id: 'rent' }),
      billOf({ id: 'car', amountCents: 50_000, lastDueOn: '2027-02-25' }),
    ]
    const found = endingsOf(bills, new Set(), TODAY)
    expect(found.map(({ billId, inMonths }) => [billId, inMonths])).toEqual([
      ['car', 3],
      ['house', 38],
    ])
    expect(found[0]).toMatchObject({ monthlyCents: 50_000, lastDueOn: '2027-02-25' })
  })

  it('takes one still owed past its last day as ending now', () => {
    const late = billOf({ lastDueOn: '2026-10-25' })
    expect(endingsOf([late], new Set(), TODAY)[0]!.inMonths).toBe(0)
  })

  it('knows which are filed as money moved, and so are no spending', () => {
    const bills = [null, 'fees', 'moves'].map((categoryId) =>
      billOf({ categoryId, lastDueOn: '2027-02-25' }),
    )
    const found = endingsOf(bills, new Set(['moves']), TODAY)
    expect(found.map(({ inSpending }) => inSpending)).toEqual([true, true, false])
  })
})

describe('spendingIn', () => {
  const ending = (fields: Partial<Ending>): Ending => ({
    billId: 'car',
    name: 'Car loan',
    monthlyCents: 50_000,
    lastDueOn: '2027-11-14',
    inMonths: 12,
    inSpending: true,
    ...fields,
  })

  it('takes out each payment once it has ended, and never goes below nothing', () => {
    const endings = [ending({}), ending({ inMonths: 24, monthlyCents: 380_000 })]
    expect(spendingIn(400_000, endings, 11)).toBe(400_000)
    expect(spendingIn(400_000, endings, 12)).toBe(350_000)
    expect(spendingIn(400_000, endings, 24)).toBe(0)
  })

  it('leaves alone what was never spending', () => {
    expect(spendingIn(400_000, [ending({ inSpending: false })], 24)).toBe(400_000)
  })
})

describe('readsLikeLoan', () => {
  it.each(['Car loan', 'Acme Motor Finance', 'Home mortgage', 'Affirm', 'Bike financing'])(
    'takes %s as one',
    (name) => expect(readsLikeLoan({ name, matchPattern: null })).toBe(true),
  )

  it('goes by what pays it too', () => {
    expect(readsLikeLoan({ name: 'Truck', matchPattern: 'acme auto lending' })).toBe(true)
  })

  it.each(['Rent', 'Internet', 'Financial Times', 'Sloane Gym'])('does not take %s', (name) => {
    expect(readsLikeLoan({ name, matchPattern: null })).toBe(false)
  })
})
