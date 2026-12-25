// The drill-down behind Spending's lead for a past period: what today's
// budgets hold, less what went out in them and outside them, is what was left
// of them (or how far over). Leeway keeps no budget history, so today's are
// all there is to measure against. The current period's math is the spending
// limit's (limit.ts). Pure.

import type { Budget } from '../../api/client'
import { paths } from '../../routes'
import type { DrillDown } from '../drill'
import { budgetDetail, categoryItem, unbudgetedTerms } from './budget'

type Money = (cents: number) => string

/** Spent in the budgets against what they hold, with each budget listed under it. */
export function budgetsDrill(budget: Budget, subtitle: string, money: Money): DrillDown {
  const { budgetedCents, budgetedSpentCents, leftCents } = budget.totals
  const over = leftCents < 0
  const tone = over ? ('problem' as const) : undefined
  return {
    title: 'Spent in your budgets',
    subtitle,
    figure: { cents: budgetedSpentCents },
    math: {
      terms: [
        { label: "Today's budgets", value: { cents: budgetedCents } },
        { label: 'spent in your budgets', value: { cents: budgetedSpentCents }, op: 'minus' },
        ...unbudgetedTerms(budget.totals),
      ],
      result: { label: over ? 'Over by' : 'Left', value: { cents: Math.abs(leftCents), tone } },
      note: "Leeway keeps no budget history, so a past period is measured against today's budgets.",
    },
    items: {
      title: 'Budgets',
      rows: budget.categories
        .filter((row) => row.kind === 'expense' && row.budgetCents !== null)
        .map((row) => categoryItem(row, budgetDetail(row, money), budget.period.offset)),
    },
    more: { to: paths.activity(), label: 'Open all activity' },
  }
}
