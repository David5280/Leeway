import { describe, expect, it } from 'vitest'
import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { debtPlans } from '../../test/planning'
import { exampleHorizon } from '../../test/horizon'
import { shadeOf } from './shade'
import {
  gainOf,
  layersOf,
  monthsDrawn,
  moreRange,
  owedAfter,
  payoffOf,
  rowsOf,
  STEP_CENTS,
  triesOf,
} from './payoff'

const HORIZON = exampleHorizon()
const planned = payoffOf(HORIZON, 0)!

describe('payoffOf', () => {
  it('is the plan’s own date and interest until the owner moves it', () => {
    expect(planned.months).toBe(HORIZON.ahead!.plan.doneIn[CARDS])
    expect(planned.totalInterestCents).toBe(HORIZON.ahead!.plan.interestCents)
  })

  it('has nothing to give before there is a plan', () => {
    expect(payoffOf(exampleHorizon({ ahead: null }), 0)).toBeNull()
  })
})

describe('moreRange', () => {
  it('goes from the minimums to about twice the plan, in whole steps', () => {
    const { least, most } = moreRange(planned)
    const beyondMinimums = planned.monthlyCents - planned.minimumsCents
    expect(Math.abs(least) % STEP_CENTS).toBe(0)
    expect(-least).toBeLessThanOrEqual(beyondMinimums)
    expect(-least).toBeGreaterThan(beyondMinimums - STEP_CENTS)
    expect(most).toBeGreaterThanOrEqual(planned.monthlyCents)
  })

  it('reaches $500 more on a small plan, and never past what is owed', () => {
    const small = { ...planned, monthlyCents: 10_000, minimumsCents: 10_000 }
    expect(moreRange(small)).toEqual({ least: 0, most: 50_000 })
    const little = { ...small, debts: [{ ...planned.debts[0]!, owedByMonth: [30_000, 0] }] }
    expect(moreRange(little).most).toBe(30_000)
  })
})

describe('triesOf', () => {
  it('finishes sooner and saves more with each amount', () => {
    const tries = triesOf(HORIZON, planned)
    expect(tries.map((one) => one.moreCents)).toEqual([5_000, 10_000, 25_000])
    const saved = tries.map((one) => one.gain.interestCents)
    expect(saved[0]).toBeGreaterThan(0)
    expect(saved).toEqual([...saved].sort((a, b) => a - b))
  })
})

describe('gainOf', () => {
  it('says nothing of months when either never gets there', () => {
    expect(gainOf(planned, { ...planned, months: null }).monthsSooner).toBeNull()
    expect(gainOf({ ...planned, months: null }, planned).monthsSooner).toBeNull()
    expect(gainOf(planned, planned)).toEqual({ monthsSooner: 0, interestCents: 0 })
  })
})

describe('monthsDrawn', () => {
  it('ends with the slower pace, between half a year and ten years', () => {
    expect(monthsDrawn({ months: 2 })).toBe(6)
    expect(monthsDrawn({ months: 14 }, { months: 31 })).toBe(31)
    expect(monthsDrawn({ months: 14 }, { months: null })).toBe(120)
  })
})

describe('layersOf', () => {
  it('stacks every debt to what is owed in all, the first one gone on top', () => {
    const span = monthsDrawn(planned)
    const layers = layersOf(planned, span)
    expect(layers.map((layer) => layer.place)).toEqual([...planned.debts.keys()].reverse())
    const top = layers.at(-1)!
    expect(top.name).toBe(planned.debts[0]!.name)
    expect(top.edge.map((point) => point.top)).toEqual(
      top.edge.map(({ month }) => owedAfter(planned, month)),
    )
    expect(top.edge.at(-1)).toMatchObject({ month: span, bottom: 0, top: 0 })
  })
})

describe('rowsOf', () => {
  const [first] = planned.debts
  const car = {
    id: 'car',
    name: 'Car loan',
    type: 'loan' as const,
    aprBps: 490,
    balanceCents: 900_000,
    minimumCents: 45_000,
  }
  const card = {
    ...car,
    id: first!.id,
    name: first!.name,
    type: 'credit' as const,
    aprBps: 2800,
  }

  it('lists the debts paid early first, then the rest on their own schedule', () => {
    const rows = rowsOf(HORIZON.today, planned, debtPlans([card, car]))
    expect(rows).toEqual([
      expect.objectContaining({
        id: first!.id,
        owedCents: first!.owedByMonth[0],
        months: first!.months,
        place: 0,
      }),
      expect.objectContaining({ id: 'car', owedCents: 900_000, place: null }),
    ])
    expect(rows[1]!.goneIn).toMatch(/^20\d\d-\d\d-01$/)
  })

  it('has every debt on its own schedule without a plan', () => {
    const rows = rowsOf(HORIZON.today, null, debtPlans([card, car]))
    expect(rows.map((row) => row.place)).toEqual([null, null])
  })
})

describe('shadeOf', () => {
  it('fades with the order, down to one last step', () => {
    expect(shadeOf(0)).toBeGreaterThan(shadeOf(1))
    expect(shadeOf(9)).toBe(shadeOf(3))
  })
})
