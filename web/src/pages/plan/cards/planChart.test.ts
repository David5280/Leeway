// The card plan chart's figures (planChart.ts): this paycheck's parts, and the
// balance line drawn from the server's month by month path. The fixture's
// cards owe $2,000, over a chart of two years.

import { describe, expect, it } from 'vitest'
import { moneyPlan, owedPath, planOption } from '../../../test/moneyPlan'
import {
  areaPath,
  balancePoints,
  CHART,
  chartSpan,
  chartTop,
  endLabel,
  lineEndWords,
  linePath,
  paycheckParts,
  spanWords,
} from './planChart'
import { optionOf } from './planText'

const money = (cents: number) => `$${Math.round(cents / 100).toLocaleString('en-US')}`

describe('paycheckParts', () => {
  it('shares the paycheck and the cash carried into it by what each part is for', () => {
    const plan = moneyPlan()
    expect(paycheckParts(plan, optionOf(plan, 'split'))).toEqual({
      cardsCents: 59_100,
      cushionCents: 59_100,
      billsCents: 60_000,
      spendingCents: 121_800,
      savingCents: 0,
    })
    const more = moneyPlan({ paycheckCents: 260_000 })
    expect(paycheckParts(more, optionOf(more, 'split')).savingCents).toBe(10_000)
  })

  it('never leaves less than nothing', () => {
    const plan = moneyPlan({ paycheckCents: 60_000 })
    expect(paycheckParts(plan, optionOf(plan, 'split')).savingCents).toBe(0)
  })
})

describe('the chart', () => {
  it('spans the longest path the server sent, and starts at what the cards owe now', () => {
    const plan = moneyPlan()
    expect(chartSpan(plan)).toBe(24)
    expect(chartTop(plan)).toBe(200_000)
  })

  it('still has a span and a top with no card debt, so nothing divides by zero', () => {
    const none = planOption('split', {})
    none.outlook = { ...none.outlook, owedByMonth: [0] }
    const plan = moneyPlan({ options: [none] })
    expect(chartSpan(plan)).toBe(1)
    expect(chartTop(plan)).toBe(1)
  })

  it('puts a point a month, owing high to nothing low, across the shared span', () => {
    const plan = moneyPlan()
    const points = balancePoints(plan, optionOf(plan, 'statement'))
    expect(points).toHaveLength(7)
    expect(points[0]).toEqual([0, 0])
    expect(points[3]).toEqual([40, 60])
    expect(points.at(-1)).toEqual([80, CHART.height])
  })

  it('draws the line through the points, and the area under it down to the base', () => {
    const points: [number, number][] = [
      [0, 0],
      [40, 60],
      [80, 120],
    ]
    expect(linePath(points)).toBe('M0 0 L40 60 L80 120')
    expect(areaPath(points)).toBe('M0 0 L40 60 L80 120 L80 120 L0 120 Z')
  })
})

describe('words on the chart', () => {
  it('names the span in years when it is whole years, else in months', () => {
    expect(spanWords(12)).toBe('In 1 year')
    expect(spanWords(24)).toBe('In 2 years')
    expect(spanWords(41)).toBe('In 41 months')
  })

  it('ends the line paid off, or with what is still owed when the chart runs out', () => {
    const plan = moneyPlan()
    expect(lineEndWords(optionOf(plan, 'statement'), money)).toBe('Paid off')
    expect(lineEndWords(optionOf(plan, 'minimums'), money)).toBe('Still $1,000 owed')
  })

  it('sets the end words beside the last point, turned inward near the right edge', () => {
    expect(endLabel([[80, 120]])).toEqual({ x: 86, y: 112, anchor: 'start' })
    expect(endLabel([[320, 60]])).toEqual({ x: 314, y: 52, anchor: 'end' })
    // Never above the top of the chart.
    expect(endLabel([[320, 0]]).y).toBe(12)
  })

  it('keeps to the chart when a path is empty', () => {
    const none = planOption('split', {})
    none.outlook = { ...none.outlook, owedByMonth: [] }
    const plan = moneyPlan({ options: [none] })
    expect(chartTop(plan)).toBe(1)
    expect(lineEndWords(none, money)).toBe('Paid off')
    expect(areaPath([])).toBe(' L0 120 L0 120 Z')
    expect(endLabel([])).toEqual({ x: 6, y: 112, anchor: 'start' })
  })
})

it('falls evenly in the fixture, so the figures above are easy to check', () => {
  expect(owedPath(6)).toHaveLength(7)
  expect(owedPath(48).at(-1)).toBe(100_000)
})
