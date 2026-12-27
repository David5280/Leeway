import { describe, expect, it } from 'vitest'
import { usualLeaving } from '../../test/horizon'
import { gapParts, monthSteps } from './monthSteps'

describe('monthSteps', () => {
  it('steps down from pay to what is left, each part starting where the one before ended', () => {
    const steps = monthSteps(
      usualLeaving(58_000, {
        ...{ sentAwayCents: 29_000, yearlyCents: 5_800 },
        ...{ bigCents: 20_000, setAsideCents: 11_600 },
      }),
    )
    expect(steps.map((step) => step.name)).toEqual([
      ...['Pay', 'Bills', 'Everyday spending', 'Moved to other accounts'],
      ...['Yearly costs', 'Big purchases', 'Set aside for goals', 'Left'],
    ])
    expect(steps[0]).toMatchObject({ from: 0, to: 1 })
    expect(steps[1]!.to).toBe(1)
    steps.slice(2).forEach((step, i) => expect(step.to).toBeCloseTo(steps[i + 1]!.from, 9))
    expect(steps.at(-1)).toMatchObject({ cents: 58_000, from: 0 })
    expect(steps.at(-1)!.to).toBeCloseTo(0.1, 9)
  })

  it('leaves out what holds nothing', () => {
    expect(monthSteps(usualLeaving(58_000)).map((step) => step.name)).toEqual([
      ...['Pay', 'Bills', 'Everyday spending', 'Left'],
    ])
  })

  it('shows what pay does not reach in a month that costs more than it brings in', () => {
    const steps = monthSteps(usualLeaving(-145_000))
    // $7,250 goes out of $5,800 in pay: the last fifth of it is what pay lacks.
    expect(steps[0]!.from).toBeCloseTo(0.2, 9)
    expect(steps.at(-1)).toMatchObject({ name: 'Short', tone: 'owe', cents: 145_000, from: 0 })
    expect(steps.at(-1)!.to).toBeCloseTo(0.2, 9)
    expect(steps.at(-2)!.from).toBeCloseTo(0, 9)
  })
})

describe('gapParts', () => {
  const sum = (parts: ReturnType<typeof gapParts>) => parts.reduce((all, one) => all + one.cents, 0)

  it('gives reasons that add up to the difference, spending over the budgets among them', () => {
    const month = usualLeaving(50_000, { sentAwayCents: 10_000 })
    const parts = gapParts(month, 80_000)
    expect(parts).toEqual([
      { name: 'Moved to other accounts', cents: -10_000 },
      { name: 'Bills and spending over your budgets', cents: -20_000 },
    ])
    expect(sum(parts)).toBe(-30_000)
  })

  it('sets big purchases apart from how the rest runs against the budgets', () => {
    const parts = gapParts(usualLeaving(30_000, { bigCents: 70_000 }), 80_000)
    expect(parts).toEqual([
      { name: 'Big purchases', cents: -70_000 },
      { name: 'Bills and spending under your budgets', cents: 20_000 },
    ])
    expect(sum(parts)).toBe(-50_000)
  })

  it('leaves out the yearly costs already saved for, which the budgets hold', () => {
    const month = usualLeaving(60_000, { yearlyCents: 30_000, yearlySavedCents: 10_000 })
    expect(gapParts(month, 80_000)).toEqual([
      { name: 'Yearly costs with nothing saved', cents: -20_000 },
    ])
  })

  it('has none when the two about agree', () => {
    expect(gapParts(usualLeaving(80_000, { sentAwayCents: 10_000 }), 81_999)).toEqual([])
  })
})
