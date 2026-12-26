// The Activity screen, a section of Spending: spending in each of the last
// twelve periods as bars, then every transaction, newest first, grouped by
// day (transactions/TransactionList.tsx), narrowed by the filters. Adding by
// hand and importing sit behind the "+" menu. Where the most went in a
// period, with every period to pick from (?period=, which This month's arrows
// set too), and the rules follow the list, beside it on a wide screen
// (spending/trends/OverTime.tsx).

import { useMemo, useRef } from 'react'
import { useAction } from '../api/hooks'
import { Shell } from '../components/Shell'
import { Icon } from '../components/ui'
import { useApp } from '../lib/app'
import { useSpendingPeriod } from './spending/period'
import { useSpendingSections } from './spending/sections'
import { OverTimeBars, OverTimePicks } from './spending/trends/OverTime'
import { AddMenu } from './transactions/AddMenu'
import { FilterBar } from './transactions/FilterBar'
import { PeriodSpent } from './transactions/PeriodSpent'
import { Rules } from './transactions/Rules'
import { TransactionList } from './transactions/TransactionList'
import { useActivityFilters } from './transactions/useActivityFilters'

export function Transactions() {
  const { settings } = useApp()
  const heading = useRef<HTMLHeadingElement>(null)
  const sections = useSpendingSections()
  const [period] = useSpendingPeriod()
  const budget = useAction('get_budget', { offset: 0 })
  const categories = useAction('list_categories')
  const all = useMemo(() => categories.data ?? [], [categories.data])
  const filters = useActivityFilters({
    periodStart: budget.data?.period.start,
    timeZone: settings.timeZone,
  })
  return (
    <Shell sections={sections}>
      <div className="act-page">
        <div className="act-main">
          <div className="act-head">
            {/* Focusable from code only: where focus lands when nothing nearer is left. */}
            <h1 ref={heading} tabIndex={-1} className="page-title">
              <Icon name="activity" size={22} />
              Activity
            </h1>
            <AddMenu categories={all} />
          </div>
          {budget.data && <PeriodSpent budget={budget.data} />}
          <OverTimeBars period={period} />
          <FilterBar filters={filters} categories={all} />
          <TransactionList filters={filters} categories={all} heading={heading} />
        </div>
        <aside className="act-side" aria-label="Over time and rules">
          <OverTimePicks period={period} />
          <Rules categories={all} />
        </aside>
      </div>
    </Shell>
  )
}
