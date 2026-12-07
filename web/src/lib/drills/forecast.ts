// The drill-down behind where the budgets land: spent in them so far, plus
// the rest of the period at each category's pace (fixed ones at their
// budget), against what they hold. Each category is listed with where it
// lands. Pure.

import type { Budget } from '../../api/client'
import type { CategoryForecast } from '../../pages/forecast/forecast'
import { paths } from '../../routes'
import type { DrillDown } from '../drill'
import { categoryItem } from './budget'

type Money = (cents: number) => string

/** Where the budgets land this period, made of so far and the rest, each category listed. */
export function forecastDrill(budget: Budget, list: CategoryForecast[], money: Money): DrillDown {
  const { budgetedCents, budgetedSpentCents, projectedBudgetedCents } = budget.totals
  const over = projectedBudgetedCents > budgetedCents
  return {
    title: 'Where your budgets land',
    subtitle: `Day ${budget.period.daysElapsed} of ${budget.period.days}`,
    figure: { cents: projectedBudgetedCents, tone: over ? 'warn' : undefined },
    math: {
      terms: [
        { label: 'Spent in your budgets so far', value: { cents: budgetedSpentCents } },
        {
          label: 'the rest at your pace',
          value: { cents: Math.max(0, projectedBudgetedCents - budgetedSpentCents) },
          op: 'plus',
        },
      ],
      result: { label: 'Lands near', value: { cents: projectedBudgetedCents } },
      note: `Your budgets hold ${money(budgetedCents)}. Flexible categories go at your last 4 weeks' daily rate; fixed ones, like rent, at their budget.`,
    },
    items: {
      title: 'Each budget',
      rows: list.map((one) =>
        categoryItem(one.row, `Lands near ${money(one.landsCents)} of ${money(one.budgetCents)}`),
      ),
    },
    more: { to: paths.budgets(), label: 'Open budgets' },
  }
}
