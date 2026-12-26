// The working part of Spending: where each category is heading, every budget
// to change in place, the bills, how spending has moved period by period and
// who it went to. The arrows step back to any earlier budget period, kept in
// the address so a page a tap deeper leads back to it.

import { useState } from 'react'
import { useAction } from '../../api/hooks'
import { BillsCard } from '../../pages/spending/BillsCard'
import { BudgetsByCategory } from '../../pages/spending/BudgetsByCategory'
import { LandingCard } from '../../pages/spending/Landing'
import { useSpendingPeriod } from '../../pages/spending/period'
import { PeriodArrows, usePeriodStanding } from '../../pages/spending/SpendingHeader'
import { MerchantsCard, SpendingTrendCard } from '../../pages/spending/TrendCards'
import { Cards } from '../Cards'

export function Budgets() {
  const [period, setPeriod] = useSpendingPeriod()
  const [suggesting, setSuggesting] = useState(false)
  const { data: budget } = useAction('get_budget', { offset: period })
  const { data: categories } = useAction('list_categories')
  return (
    <Cards
      title="Budgets, bills and trends"
      about={usePeriodStanding(period, budget)}
      controls={<PeriodArrows period={period} onStep={setPeriod} />}
    >
      {budget && <LandingCard budget={budget} offset={period} />}
      {period === 0 && <BillsCard />}
      {budget && <SpendingTrendCard period={period} budget={budget} />}
      {budget && <MerchantsCard period={period} budget={budget} />}
      {budget && categories && (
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
