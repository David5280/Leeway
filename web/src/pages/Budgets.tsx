// Budgets, a section of Spending: every spending category with its budget,
// changed in place with a tap, then income and transfers, on the budget
// period Spending is on (?period=), with the same arrows to step back. A new
// category and budgets suggested from your spending start here. On a past
// period it is read-only (spending/BudgetsByCategory.tsx says why).

import { useState } from 'react'
import { useAction } from '../api/hooks'
import { Shell } from '../components/Shell'
import { LoadingOrError } from '../components/ui'
import { BudgetsByCategory } from './spending/BudgetsByCategory'
import { useSpendingPeriod } from './spending/period'
import { useSpendingSections } from './spending/sections'
import { SpendingHeader } from './spending/SpendingHeader'

export function BudgetsPage() {
  const [period, setPeriod] = useSpendingPeriod()
  const [suggesting, setSuggesting] = useState(false)
  const sections = useSpendingSections()
  const budget = useAction('get_budget', { offset: period })
  const categories = useAction('list_categories')
  return (
    <Shell sections={sections}>
      <SpendingHeader title="Budgets" period={period} budget={budget.data} onStep={setPeriod} />
      {budget.data && categories.data ? (
        <BudgetsByCategory
          budget={budget.data}
          categories={categories.data}
          suggesting={suggesting}
          onSuggesting={setSuggesting}
        />
      ) : (
        <LoadingOrError error={budget.error ?? categories.error} />
      )}
    </Shell>
  )
}
