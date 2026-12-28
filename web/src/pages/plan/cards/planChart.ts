// The figures behind the card plan chart (CardPlanChart.tsx), kept apart from
// the drawing so they can be tested alone: how a plan splits this paycheck,
// and the balance line it draws from the server's own month by month path
// (get_money_plan's owedByMonth, the same simulation every payoff date comes
// from), so the chart can never disagree with Home or the dates beside it.

import type { MoneyPlan, PlanOption } from './planText'

type Money = (cents: number) => string

/** The money planned with this paycheck, under one plan, by what it is for. */
export interface PaycheckParts {
  cardsCents: number
  cushionCents: number
  billsCents: number
  spendingCents: number
  /** Goals and any other savings the plan makes. */
  savingCents: number
}

/** How a plan splits the paycheck and the cash carried into it; saving is what the others leave, never below zero. */
export function paycheckParts(plan: MoneyPlan, option: PlanOption): PaycheckParts {
  const {
    toCardsCents: cardsCents,
    toCushionCents: cushionCents,
    toBillsCents: billsCents,
    toSpendingCents: spendingCents,
  } = option
  const planned = cardsCents + cushionCents + billsCents + spendingCents
  return {
    cardsCents,
    cushionCents,
    billsCents,
    spendingCents,
    savingCents: Math.max(0, plan.paycheckCents + plan.carriedCents - planned),
  }
}

/** The chart's drawing area, in SVG units: the line runs left to right, owing high to nothing low. */
export const CHART = { width: 320, height: 120 } as const

/** The months every plan's line is drawn over: the server sends each path over the same span. */
export const chartSpan = (plan: MoneyPlan): number =>
  Math.max(1, ...plan.options.map((option) => option.outlook.owedByMonth.length - 1))

/** What the cards owe at the start, the top of the chart; every plan starts from the same balances. */
export const chartTop = (plan: MoneyPlan): number =>
  Math.max(1, ...plan.options.map((option) => option.outlook.owedByMonth[0] ?? 0))

/** One plan's balance as points on the chart, a point a month. */
export function balancePoints(plan: MoneyPlan, option: PlanOption): [number, number][] {
  const span = chartSpan(plan)
  const top = chartTop(plan)
  return option.outlook.owedByMonth.map((owed, month) => [
    round((month / span) * CHART.width),
    round(CHART.height - (owed / top) * CHART.height),
  ])
}

/** The balance line through the points, as an SVG path. */
export const linePath = (points: readonly [number, number][]): string =>
  points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ')

/** The area under the line down to nothing owed: the balance carried, which is what charges interest. */
export function areaPath(points: readonly [number, number][]): string {
  const lastX = points.at(-1)?.[0] ?? 0
  return `${linePath(points)} L${lastX} ${CHART.height} L0 ${CHART.height} Z`
}

/** The chart's span in words for its right edge: "In 2 years", "In 18 months". */
export function spanWords(months: number): string {
  if (months % 12 === 0) return months === 12 ? 'In 1 year' : `In ${months / 12} years`
  return `In ${months} months`
}

/** Where the line ends: paid off, or what is still owed when the chart runs out. */
export function lineEndWords(option: PlanOption, money: Money): string {
  const owed = option.outlook.owedByMonth.at(-1) ?? 0
  return owed > 0 ? `Still ${money(owed)} owed` : 'Paid off'
}

/** SVG coordinates to a tenth, so a path stays short and steady between renders. */
const round = (value: number) => Math.round(value * 10) / 10

/** Where the words at the end of the line sit: beside its last point, turned inward near the right edge. */
export function endLabel(points: readonly [number, number][]): {
  x: number
  y: number
  anchor: 'start' | 'end'
} {
  const [x, y] = points.at(-1) ?? [0, CHART.height]
  const nearRight = x > CHART.width * 0.6
  return {
    x: nearRight ? x - 6 : x + 6,
    y: Math.max(12, y - 8),
    anchor: nearRight ? 'end' : 'start',
  }
}
