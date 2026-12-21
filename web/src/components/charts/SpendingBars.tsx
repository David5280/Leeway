// What went out in each budget period, oldest first, as get_trends returns
// them, drawn against today's total budget: Home's Spending over time card and
// Activity's bars, a tap deeper from This month. Like is held to
// like: the solid part of each bar is spending in the categories that have a
// budget, the part the line covers, and only it turns red past the line. The
// rest of the bar, drawn light, is spending outside any budget.

import type { Output } from '../../api/client'
import { useApp } from '../../lib/app'
import { periodBarLabel } from '../../lib/format'
import { PeriodBars } from './PeriodBars'

export type Trends = Output<'get_trends'>

/** The key under the bars: what the solid and light parts are, or that each bar is all spending. */
export function spendingKey(budgeted: boolean): string {
  return budgeted
    ? 'Solid: spending in your budgets, held to the line. Light: spending outside any budget.'
    : 'All spending, in a budget or not.'
}

export function SpendingBars({
  trends,
  budgetCents,
  period,
}: {
  trends: Trends
  /** The budgets' total now, drawn as the line to stay under; null with none set. */
  budgetCents: number | null
  /** The period on screen, whose date is bold: 0 for the running one, -1 for the last. */
  period: number
}) {
  const { settings } = useApp()
  const budgeted = budgetCents !== null && budgetCents > 0
  return (
    <>
      <PeriodBars
        label="Spending by period"
        overIsProblem
        budgetCents={budgetCents}
        bars={trends.map((trend) => ({
          label: periodBarLabel(trend.start, settings.period.kind, settings.locale),
          cents: trend.spentCents,
          current: trend.offset === 0,
          shown: trend.offset === period,
          ...(budgeted ? { coveredCents: trend.budgetedSpentCents } : {}),
        }))}
      />
      <p className="small muted">{spendingKey(budgeted)}</p>
    </>
  )
}
