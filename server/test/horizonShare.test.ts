import { describe, expect, it } from 'vitest'
import type { Move } from '../src/domain/horizon/moves.js'
import { shareOut } from '../src/domain/horizon/share.js'

const move = (kind: Move['kind'], amountCents: number, mustCents = 0) =>
  ({ kind, amountCents, mustCents }) as Move

/** $500 to the cards ($50 of it due), $200 saved, $300 for fun and $40 no plan covers. */
const NOW = {
  moves: [move('pay_debt', 50_000, 5_000), move('save', 20_000)],
  funLeftCents: 30_000,
  unplannedCents: 4_000,
}
const splurge = (splurgeCents: number, now = NOW) =>
  shareOut(now, { toCardsCents: null, splurgeCents })
const cards = (toCardsCents: number) => shareOut(NOW, { toCardsCents, splurgeCents: 0 })

const NOTHING = {
  fromFunCents: 0,
  fromUnplannedCents: 0,
  fromSavingsCents: 0,
  fromCardsCents: 0,
  beyondCents: 0,
}

describe('shareOut', () => {
  it('leaves the plan as it is until the owner says otherwise', () => {
    expect(splurge(0)).toEqual({
      toCardsCents: 50_000,
      toSavingsCents: 20_000,
      funCents: 30_000,
      unplannedCents: 4_000,
      splurge: NOTHING,
      cardsRange: { least: 5_000, most: 104_000 },
    })
  })

  it('takes a splurge out of fun money alone while it covers it', () => {
    expect(splurge(12_500)).toMatchObject({
      toCardsCents: 50_000,
      toSavingsCents: 20_000,
      funCents: 17_500,
      splurge: { ...NOTHING, fromFunCents: 12_500 },
    })
  })

  it('then takes cash no plan covers, savings, and the cards beyond what is due', () => {
    expect(splurge(70_000)).toMatchObject({
      toCardsCents: 34_000,
      toSavingsCents: 0,
      funCents: 0,
      unplannedCents: 0,
      splurge: {
        fromFunCents: 30_000,
        fromUnplannedCents: 4_000,
        fromSavingsCents: 20_000,
        fromCardsCents: 16_000,
        beyondCents: 0,
      },
    })
  })

  it('never touches what is due, and says how far past the money it goes', () => {
    const { toCardsCents, splurge: cost, cardsRange } = splurge(120_000)
    expect(toCardsCents).toBe(5_000)
    expect(cost.beyondCents).toBe(21_000)
    expect(cardsRange).toEqual({ least: 5_000, most: 5_000 })
  })

  it('gives back to fun money what the cards go without', () => {
    expect(cards(10_000)).toMatchObject({ toCardsCents: 10_000, funCents: 70_000 })
    // Never below what is due.
    expect(cards(0)).toMatchObject({ toCardsCents: 5_000, funCents: 75_000 })
  })

  it('takes more for the cards from fun, then the rest, and no more than there is', () => {
    expect(cards(82_000)).toMatchObject({
      funCents: 0,
      unplannedCents: 2_000,
      toSavingsCents: 20_000,
    })
    expect(cards(900_000)).toMatchObject({ toCardsCents: 104_000, funCents: 0, toSavingsCents: 0 })
  })

  it('sends the cards no more than they owe', () => {
    const capped = shareOut(NOW, { toCardsCents: 90_000, splurgeCents: 0 }, 60_000)
    expect(capped).toMatchObject({ toCardsCents: 60_000, cardsRange: { most: 60_000 } })
  })

  it('keeps every dollar, whatever is chosen', () => {
    for (const toCardsCents of [null, 0, 30_000, 70_000, 200_000]) {
      for (const splurgeCents of [0, 20_000, 60_000, 99_000]) {
        const shared = shareOut(NOW, { toCardsCents, splurgeCents })
        const { funCents, toSavingsCents, unplannedCents } = shared
        const kept = shared.toCardsCents + funCents + toSavingsCents + unplannedCents
        expect(kept + splurgeCents).toBe(104_000)
      }
    }
  })

  it('has nothing to share with no moves and no fun money', () => {
    const nothing = splurge(10_000, { moves: [], funLeftCents: 0, unplannedCents: 0 })
    expect(nothing).toMatchObject({ toCardsCents: 0, splurge: { ...NOTHING, beyondCents: 10_000 } })
  })
})
