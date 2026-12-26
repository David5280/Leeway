import { describe, expect, it } from 'vitest'
import { FORECAST } from '../../test/billsAhead'
import { labelsFor, stemsOf, type PlacedStem } from './stems'
import { weeksOf } from './weeks'

const [phone] = stemsOf(weeksOf(FORECAST))
const money = (cents: number) => `$${cents / 100}`

/** A stem of one thing due, placed. */
const stem = (name: string, x: number, top: number, cents: number): PlacedStem => ({
  ...phone!,
  key: name,
  due: [{ ...phone!.due[0]!, name, cents }],
  cents,
  x,
  top,
})
const named = (stems: PlacedStem[], width = 400) =>
  labelsFor(stems, width, money).map((label) => label.name)

describe('stemsOf', () => {
  it('stands a day’s money on one stem, with what rides on a card beside it', () => {
    const { paychecks, ...rest } = weeksOf(FORECAST)
    const [first] = paychecks
    const again = { ...first!.due[0]!, key: 'again', cents: 2_000 }
    const riding = { ...again, key: 'riding', kind: 'on_card' as const }
    const due = [...first!.due, again, riding]
    const stems = stemsOf({ ...rest, paychecks: [{ ...first!, due }] })
    expect(stems.map((one) => [one.onCard, one.cents, one.due.length])).toEqual([
      [false, 8_000, 2],
      [true, 2_000, 1],
    ])
  })

  it('has none for an event with no amount to go by', () => {
    const names = stemsOf(weeksOf(FORECAST)).flatMap((one) => one.due.map((due) => due.name))
    expect(names).toEqual(['Phone', 'Rent', 'Streaming', 'Acme Card payment'])
  })
})

describe('labelsFor', () => {
  it('names the largest first, and leaves out one whose words would touch another’s', () => {
    expect(named([stem('Water', 110, 200, 4_000), stem('Rent', 100, 180, 90_000)])).toEqual([
      'Rent',
    ])
    expect(named([stem('Water', 300, 200, 4_000), stem('Rent', 100, 180, 90_000)])).toEqual([
      'Rent',
      'Water',
    ])
  })

  it('leaves out one whose words a taller stem runs through', () => {
    // The tall one is too near the top for words of its own.
    expect(named([stem('Water', 100, 200, 4_000), stem('Rent', 110, 20, 90_000)])).toEqual([])
  })

  it('keeps words by the edge inside the drawing, and drops those wider than it', () => {
    const [label] = labelsFor([stem('Insurance', 2, 200, 4_000)], 400, money)
    expect(label!.x).toBeGreaterThan(30)
    expect(named([stem('Insurance', 2, 200, 4_000)], 50)).toEqual([])
  })

  it('counts what else stands on the same stem', () => {
    const rent = stem('Rent', 200, 200, 90_000)
    expect(named([{ ...rent, due: [...rent.due, ...rent.due] }])).toEqual(['Rent and 1 more'])
  })
})
