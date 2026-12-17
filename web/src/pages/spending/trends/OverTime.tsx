// Spending over time: what went out in each of the last twelve budget periods
// as bars against today's budgets (the part in budgets held to the line, see
// SpendingBars), then where the most went in one period, then each period as
// a row, newest first, that picks it. The period picked rides in the query
// (?period=), so the sections and Back keep it. The rows are all spending, in
// a budget or not, while Spending leads with spent in your budgets, so each
// is labeled to keep the two from reading as a mismatch.

import { Link } from 'react-router-dom'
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

/** The page's cards: the bars across the top, then one period's merchants beside the periods. */
export function OverTime({ period, when }: { period: number; when: string }) {
  const trends = useAction('get_trends', { periods: OVER_TIME_PERIODS })
  const budget = useAction('get_budget', { offset: 0 })
  const { settings } = useApp()
  return (
    <>
      {trends.data ? (
        // The bars run across a wide page, so the two lists sit side by side under them.
        <Card static="chart" label="Spending by period" className="stack-sm page-across">
          <SectionHead icon="growth" title={`Each ${periodWord(settings.period.kind)}`} />
          {/* The line is today's budgets; until they load the bars stand alone. */}
          <SpendingBars
            trends={trends.data}
            budgetCents={budget.data?.totals.budgetedCents || null}
          />
        </Card>
      ) : (
        <LoadingOrError error={trends.error} label="Loading spending over time" />
      )}
      <MerchantsList period={period} when={when} />
      {trends.data && <PeriodRows trends={trends.data} picked={period} />}
    </>
  )
}

/** Each period, newest first; a tap shows where its money went, the picked one marked. */
function PeriodRows({ trends, picked }: { trends: Trends; picked: number }) {
  const { settings } = useApp()
  const word = periodWord(settings.period.kind)
  const newestFirst = [...trends].reverse()
  return (
    <Card static="list" label="Periods" className="tight stack-sm">
      <SectionHead icon="calendar" title="Pick a period" />
      {newestFirst.map((period) => (
        <Link
          key={period.start}
          to={paths.spendingOverTime(period.offset)}
          // Picking another period swaps this page's lists; Back still leaves the page.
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
