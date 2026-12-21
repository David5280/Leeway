// Spending over time, on Activity: what went out in each of the last twelve
// budget periods as bars against today's budgets (the part in budgets held to
// the line, see SpendingBars), then where the most went in one period beside
// each period as a row, newest first, that picks it. The period picked rides
// in the query (?period=) with Activity's filters, so the sections and Back
// keep it. The rows are all spending, in a budget or not, while This month
// leads with spent in your budgets, so each is labeled to keep the two from
// reading as a mismatch.

import { Link, useSearchParams } from 'react-router-dom'
import { useAction } from '../../../api/hooks'
import { SpendingBars, type Trends } from '../../../components/charts/SpendingBars'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { LoadingOrError } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { periodLabel, periodWord } from '../../../lib/format'
import { paths } from '../../../routes'
import { periodDistance } from '../period'
import { MerchantsList } from './MerchantsList'

/** How many budget periods the page reaches back, the current one included. */
export const OVER_TIME_PERIODS = 12

/** The period `period` back in words: its dates once its budget loads, how far back until then. */
export function usePeriodWhen(period: number): string {
  const { settings } = useApp()
  // The same read This month made, so the dates come from its cache.
  const budget = useAction('get_budget', { offset: period })
  return budget.data
    ? periodLabel(budget.data.period.start, budget.data.period.end, settings.locale)
    : periodDistance(period, periodWord(settings.period.kind))
}

/** Spending in each of the last twelve periods as bars, the line at today's budgets. */
export function OverTimeBars({ period }: { period: number }) {
  const trends = useAction('get_trends', { periods: OVER_TIME_PERIODS })
  const budget = useAction('get_budget', { offset: 0 })
  const { settings } = useApp()
  if (!trends.data) {
    return <LoadingOrError error={trends.error} label="Loading spending over time" />
  }
  return (
    <Card static="chart" label="Spending by period" className="stack-sm">
      <SectionHead icon="growth" title={`Each ${periodWord(settings.period.kind)}`} />
      {/* The line is today's budgets; until they load the bars stand alone. */}
      <SpendingBars
        trends={trends.data}
        budgetCents={budget.data?.totals.budgetedCents || null}
        period={period}
      />
    </Card>
  )
}

/** Where the most went in the period picked, then every period to pick from. */
export function OverTimePicks({ period }: { period: number }) {
  const trends = useAction('get_trends', { periods: OVER_TIME_PERIODS })
  return (
    <>
      <MerchantsList period={period} when={usePeriodWhen(period)} />
      {trends.data && <PeriodRows trends={trends.data} picked={period} />}
    </>
  )
}

/** Activity's address on the period `offset` back, keeping the filters it has. */
function periodSearch(current: URLSearchParams, offset: number): string {
  const next = new URLSearchParams(current)
  if (offset === 0) next.delete('period')
  else next.set('period', String(offset))
  return paths.activity(next)
}

/** Each period, newest first; a tap shows where its money went, the picked one marked. */
function PeriodRows({ trends, picked }: { trends: Trends; picked: number }) {
  const { settings } = useApp()
  const [params] = useSearchParams()
  const word = periodWord(settings.period.kind)
  const newestFirst = [...trends].reverse()
  return (
    <Card static="list" label="Periods" className="tight stack-sm">
      <SectionHead icon="calendar" title="Pick a period" />
      {newestFirst.map((period) => (
        <Link
          key={period.start}
          to={periodSearch(params, period.offset)}
          // Picking another period swaps the merchants; Back still leaves the page.
          replace
          aria-current={period.offset === picked ? 'true' : undefined}
          className="list-row clickrow link-row period-row"
        >
          <span className="grow stack-sm link-row-words">
            <span className="link-row-label">
              {periodLabel(period.start, period.end, settings.locale)}
            </span>
            <span className="small muted">{periodDistance(period.offset, word)}</span>
          </span>
          <span className="link-row-figure">
            <Money cents={period.spentCents} />
            <span className="small muted">all spending</span>
          </span>
        </Link>
      ))}
    </Card>
  )
}
