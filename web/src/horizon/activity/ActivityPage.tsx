// Activity in the new look: a search that answers. What anything costs in an
// average month leads, then the last twelve months of it as bars, and the
// transactions behind them, narrowed to one month with a press. Where the
// most went and the rules that file it all are beside the list.

import { keepPreviousData } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { useAction } from '../../api/hooks'
import { Shell } from '../../components/Shell'
import { useApp } from '../../lib/app'
import { monthYear } from '../../lib/format'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { useSpendingPeriod } from '../../pages/spending/period'
import { useSpendingSections } from '../../pages/spending/sections'
import { OverTimeBars, OverTimePicks } from '../../pages/spending/trends/OverTime'
import { AddMenu } from '../../pages/transactions/AddMenu'
import { monthOf, monthPicked } from '../../pages/transactions/filters'
import { FilterBar } from '../../pages/transactions/FilterBar'
import { Rules } from '../../pages/transactions/Rules'
import { TransactionList } from '../../pages/transactions/TransactionList'
import {
  useActivityFilters,
  type ActivityFilters,
} from '../../pages/transactions/useActivityFilters'
import '../horizon.css'
import { Problem, WIDE } from '../Page'
import './activity.css'
import { ActivityHeadline } from './ActivityHeadline'
import { MonthBars } from './MonthBars'
import { MonthReadout } from './MonthReadout'
import { aboutWords, wayOf, type Totals } from './months'

export function ActivityPage() {
  const { settings } = useApp()
  const heading = useRef<HTMLHeadingElement>(null)
  const [period] = useSpendingPeriod()
  const budget = useAction('get_budget', { offset: 0 })
  const categories = useAction('list_categories')
  const all = useMemo(() => categories.data ?? [], [categories.data])
  const accounts = useAction('list_accounts')
  const filters = useActivityFilters({
    periodStart: budget.data?.period.start,
    timeZone: settings.timeZone,
  })
  // The list's own filters, less what only a list has: a page, and rows left out of totals.
  const { includeExcluded: _excluded, limit: _limit, ...asked } = filters.input
  const totals = useAction('get_transaction_totals', asked, {
    enabled: filters.ready,
    placeholderData: keepPreviousData,
  })
  const about = aboutWords(
    // The search as it was asked, once typing settles.
    { ...filters, search: asked.search ?? '' },
    {
      categories: all,
      accountName: accounts.data?.find((one) => one.id === filters.accountId)?.name,
    },
  )
  return (
    <Shell sections={useSpendingSections()}>
      <div className="hz">
        {/* Quiet while a new search is worked out, so no old figure is read as its answer. */}
        <div
          className={totals.isPlaceholderData ? 'hz-view hz-waiting' : 'hz-view'}
          aria-busy={totals.isPlaceholderData}
        >
          <div className="hz-lead">
            {totals.data && (
              <ActivityHeadline
                totals={totals.data}
                about={about}
                days={{ range: filters.range, start: asked.start }}
              />
            )}
            {totals.error && !totals.data && (
              <Problem>Leeway couldn’t add these up just now. {totals.error.message}</Problem>
            )}
            <FilterBar filters={filters} categories={all} />
          </div>
          {totals.data && <Months totals={totals.data} filters={filters} />}
        </div>
      </div>
      <div className="act-page">
        <div className="act-main">
          <div className="act-head">
            {/* Focusable from code only: where focus lands when nothing nearer is left. */}
            <h2 ref={heading} tabIndex={-1}>
              Every transaction
            </h2>
            <AddMenu categories={all} />
          </div>
          <TransactionList filters={filters} categories={all} heading={heading} />
        </div>
        <aside className="act-side" aria-label="Over time and rules">
          <OverTimeBars period={period} />
          <OverTimePicks period={period} />
          <Rules categories={all} />
        </aside>
      </div>
    </Shell>
  )
}

/** The last twelve months of the search, the one looked at, and the press that lists only that one. */
function Months({ totals, filters }: { totals: Totals; filters: ActivityFilters }) {
  const { locale } = useApp().settings
  const wide = useMediaQuery(WIDE)
  const { months, averageMonth } = totals
  const last = months.length - 1
  const [looked, setLooked] = useState<number | null>(null)
  const listed = months.findIndex((month) => month.start === monthPicked(filters.range))
  // The month the list is narrowed to, until the owner looks at another.
  const picked = looked ?? (listed >= 0 ? listed : last)
  const month = months[picked]!
  const way = wayOf(totals)
  return (
    <>
      <MonthReadout month={month} average={averageMonth} way={way} />
      <section className="hz-wide" aria-labelledby="months">
        <h2 id="months">Month by month</h2>
        {averageMonth && <p className="hz-hint">The dashed line is an average month.</p>}
        <MonthBars totals={totals} way={way} picked={picked} wide={wide} onPick={setLooked} />
        {picked === listed ? (
          <button type="button" className="hz-chip" onClick={() => filters.setRange('period')}>
            Back to this period
          </button>
        ) : (
          <button
            type="button"
            className="hz-chip"
            onClick={() => filters.setRange(monthOf(month.start))}
          >
            List only {monthYear(month.start, locale)}
          </button>
        )}
      </section>
    </>
  )
}
