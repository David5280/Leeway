// What the next paycheck can do, on the example Horizon.

import { describe, expect, it } from 'vitest'
import { exampleHorizon } from '../test/horizon'
import { nextPaycheck } from './nextPaycheck'

const horizon = exampleHorizon({ now: { moves: [] } })
const { stretches } = horizon.paychecks!
/** With this much to spare from the next paycheck, and nothing said of the others. */
const sparing = (cents: number) => ({ stretches, spareCents: stretches.map(() => cents) })

describe('nextPaycheck', () => {
  it('is what it spares, for the debt the next dollar should go to', () => {
    expect(nextPaycheck(horizon, sparing(70_000))).toEqual({
      payday: '2026-03-20',
      kind: 'send',
      name: 'Everyday card',
      cents: 70_000,
      percent: 26,
    })
  })

  it('is never more than is owed there', () => {
    expect(nextPaycheck(horizon, sparing(500_000))!.cents).toBe(180_000)
  })

  it('is how far it falls short of its own bills', () => {
    const short = { payday: '2026-03-20', kind: 'short', cents: 30_000 }
    expect(nextPaycheck(horizon, sparing(-30_000))).toEqual(short)
  })

  it('is nothing with too little either way, no paycheck ahead or no debt', () => {
    expect(nextPaycheck(horizon, sparing(1_999))).toBeNull()
    expect(nextPaycheck(horizon, sparing(-1_999))).toBeNull()
    expect(nextPaycheck(horizon, { stretches: [], spareCents: [] })).toBeNull()
    expect(nextPaycheck({ ...horizon, ahead: null }, sparing(70_000))).toBeNull()
    const nextDollar = { uses: [], close: false }
    expect(nextPaycheck({ ...horizon, nextDollar }, sparing(70_000))).toBeNull()
  })
})
