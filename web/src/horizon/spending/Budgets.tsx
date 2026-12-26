// The working part of Spending: where each category is heading, every budget
// to change in place, the bills, how spending has moved period by period and
// who it went to. All of the budget running now.

import { useState } from 'react'
import type { Budget } from '../../api/client'
import { useAction } from '../../api/hooks'
import { BillsCard } from '../../pages/spending/BillsCard'
import { BudgetsByCategory } from '../../pages/spending/BudgetsByCategory'
import { LandingCard } from '../../pages/spending/Landing'
import { MerchantsCard, SpendingTrendCard } from '../../pages/spending/TrendCards'
import { Cards } from '../Cards'

export function Budgets({ budget }: { budget: Budget }) {
  const [suggesting, setSuggesting] = useState(false)
  const { data: categories } = useAction('list_categories')
  return (
    <Cards title="Budgets, bills and trends">
      <LandingCard budget={budget} offset={0} />
      <BillsCard />
      <SpendingTrendCard period={0} budget={budget} />
      <MerchantsCard period={0} budget={budget} />
      {categories && (
        <BudgetsByCategory
          budget={budget}
          categories={categories}
          suggesting={suggesting}
          onSuggesting={setSuggesting}
        />
      )}
    </Cards>
  )
}
