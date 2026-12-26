import { describe, expect, it } from 'vitest'
import { usualLeaving } from '../../test/horizon'
import { monthSteps } from './monthSteps'

describe('monthSteps', () => {
  it('steps down from pay to what is left, each part starting where the one before ended', () => {
    const steps = monthSteps(
      usualLeaving(58_000, { sentAwayCents: 29_000, yearlyCents: 5_800, setAsideCents: 11_600 }),
    )
    expect(steps.map((step) => step.name)).toEqual([
      ...['Pay', 'Bills', 'Everyday spending', 'Moved to other accounts'],
      ...['Yearly costs', 'Set aside for goals', 'Left'],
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
