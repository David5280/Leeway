// How the paychecks ahead cover one that falls short (horizon/coverShort.ts).

import { describe, expect, it } from 'vitest'
import { coverShort, neededFrom } from '../src/domain/horizon/coverShort.js'
import type { Stretch } from '../src/domain/horizon/stretches.js'

const PAYDAYS = ['2026-11-27', '2026-12-11', '2026-12-24']

const stretch = (from: string, paid = true): Stretch => ({
  ...{ from, to: from, paid, startCents: 0, due: [], everydayCents: 0 },
})
/** Today until payday, then three paychecks. */
const STRETCHES = [stretch('2026-11-17', false), ...PAYDAYS.map((day) => stretch(day))]

describe('coverShort', () => {
  it('leaves paychecks that cover their own alone', () => {
    expect(coverShort(STRETCHES, [10, 20, 0, 30], 0)).toEqual({
      spareCents: [10, 20, 0, 30],
      kept: [],
    })
  })

  it('covers a short one from the nearest before it, then from the one before that', () => {
    expect(coverShort(STRETCHES, [500, 100, 30, -80], 0)).toEqual({
      spareCents: [500, 50, 0, 0],
      kept: [
        { from: '2026-12-11', payday: '2026-12-24', cents: 30 },
        { from: '2026-11-27', payday: '2026-12-24', cents: 50 },
      ],
    })
  })

  it('uses what is kept already first, and no dollar twice', () => {
    expect(coverShort(STRETCHES, [0, -20, 100, -50], 40)).toEqual({
      spareCents: [0, 0, 70, 0],
      kept: [
        { from: null, payday: '2026-11-27', cents: 20 },
        { from: null, payday: '2026-12-24', cents: 20 },
        { from: '2026-12-11', payday: '2026-12-24', cents: 30 },
      ],
    })
  })

  it('never takes from today’s money, or from a paycheck that comes after', () => {
    expect(coverShort(STRETCHES, [900, -60, 0, 500], 0)).toEqual({
      spareCents: [900, -60, 0, 500],
      kept: [],
    })
  })
})

describe('neededFrom', () => {
  it('is what the paychecks from a payday on cannot cover between them, and the first that lacks it', () => {
    expect(neededFrom(STRETCHES, [900, 50, -70, -30], '2026-11-27')).toEqual({
      cents: 50,
      payday: '2026-12-11',
    })
    // From the payday after, the one before it can no longer help.
    expect(neededFrom(STRETCHES, [900, 50, -70, -30], '2026-12-11')).toEqual({
      cents: 100,
      payday: '2026-12-11',
    })
  })

  it('is nothing when each covers its own, or with no payday in sight', () => {
    expect(neededFrom(STRETCHES, [0, 50, -50, 0], '2026-11-27')).toBeNull()
    expect(neededFrom(STRETCHES.slice(0, 1), [-90], '2026-11-27')).toBeNull()
  })
})
