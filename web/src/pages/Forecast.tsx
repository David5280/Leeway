// Forecast, a section of Spending: where this budget period lands at the
// pace you are spending, the budgets together and each one, then the bills
// and card payments still to pay before payday, then the six weeks ahead
// week by week: paydays, bills and, with a calendar linked, events likely to
// cost money, and trips (plan/Ahead.tsx). It is always about now and what
// comes next; looking back is Over time's. With no budget yet it says where
// to set one, and the weeks ahead still show.

import { Link } from 'react-router-dom'
import { useAction } from '../api/hooks'
import { Card } from '../components/design/Card'
import { SectionHead } from '../components/design/SectionHead'
import { Shell } from '../components/Shell'
import { LoadingOrError } from '../components/ui'
import { paths } from '../routes'
import { BillsAhead } from './forecast/BillsAhead'
import { AheadSection } from './plan/Ahead'
import { CategoryForecasts } from './forecast/CategoryForecasts'
import { categoryForecasts } from './forecast/forecast'
import { ForecastLead } from './forecast/ForecastLead'
import { useSpendingSections } from './spending/sections'

export function ForecastPage() {
  const budget = useAction('get_budget', { offset: 0 })
  const flow = useAction('get_cash_flow')
  const list = budget.data && categoryForecasts(budget.data)
  return (
    <Shell columns sections={useSpendingSections()}>
      <h1>Forecast</h1>
      {!list && <LoadingOrError error={budget.error} />}
      {list?.length === 0 && <NoBudgets />}
      {budget.data && list && list.length > 0 && (
        <>
          <ForecastLead budget={budget.data} list={list} />
          <CategoryForecasts list={list} />
        </>
      )}
      {flow.data && <BillsAhead flow={flow.data} />}
      <AheadSection />
    </Shell>
  )
}

/** Before any category has a budget: there is nothing to forecast against. */
function NoBudgets() {
  return (
    <Card static="empty" label="Forecast" className="stack-sm">
      <SectionHead icon="pace" title="Nothing to forecast yet" />
      <p className="muted">Give a few categories a budget, and this shows where each one lands.</p>
      <Link to={paths.budgets()} className="btn tap">
        Set budgets
      </Link>
    </Card>
  )
}
