// Spending's two trend cards, drawn in place rather than as rows to open: the
// last few periods as bars against today's budgets, with how the period on
// screen compares to what came before it, and the merchants that took the most
// in that period, with how much of all spending the biggest one took. Each
// leads on to its own page for the full view.

import { Link } from 'react-router-dom'
import type { Budget } from '../../api/client'
import { useAction } from '../../api/hooks'
import { SpendingBars, type Trends } from '../../components/charts/SpendingBars'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { MerchantRows, type Merchants } from '../../components/MerchantRows'
import { Icon, LoadingOrError } from '../../components/ui'
import { useApp } from '../../lib/app'
import { periodWord } from '../../lib/format'
import { paths } from '../../routes'
import { periodDistance } from './period'
import { shareOf } from '../../widgets/TabVisuals'

/** Periods the over-time card draws: the current one and five before it. */
export const TREND_CARD_PERIODS = 6

/** Merchants the card lists: enough to see the order, the rest a tap away. */
export const MERCHANTS_SHOWN = 5

/** The period on screen beside the average of the periods drawn before it. */
export interface PeriodAgainstUsual {
  spentCents: number
  usualCents: number
}

/**
 * How the period `period` periods back compares with the periods before it
 * in `trends` (oldest first). A period with nothing spent is left out of the
 * usual, as it is most likely from before the bank history starts. Null when
 * the period is not among them, or nothing before it makes a usual.
 */
export function againstUsual(trends: Trends, period: number): PeriodAgainstUsual | null {
  const index = trends.findIndex((one) => one.offset === period)
  const earlier = trends.slice(0, Math.max(index, 0)).filter((one) => one.spentCents > 0)
  if (index < 0 || earlier.length === 0) return null
  const total = earlier.reduce((sum, one) => sum + one.spentCents, 0)
  return { spentCents: trends[index]!.spentCents, usualCents: Math.round(total / earlier.length) }
}

/** The way on to a trend's own page, at the card's foot. */
function MoreLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="list-row clickrow link-row">
      <span className="grow link-row-label">{label}</span>
      <Icon name="forward" size={18} />
    </Link>
  )
}

export function SpendingTrendCard({ period, budget }: { period: number; budget: Budget }) {
  const { settings } = useApp()
  const word = periodWord(settings.period.kind)
  const trends = useAction('get_trends', { periods: TREND_CARD_PERIODS })
  return (
    <Card static="chart" label="Spending over time" className="stack-sm">
      <SectionHead icon="growth" title="Spending over time" />
      {trends.data ? (
        <>
          <UsualLine compare={againstUsual(trends.data, period)} isCurrent={period === 0} />
          {/* The line is today's budgets, the one each period is held to now. */}
          <SpendingBars trends={trends.data} budgetCents={budget.totals.budgetedCents || null} />
          <p className="small muted">All spending, in a budget or not.</p>
        </>
      ) : (
        <LoadingOrError error={trends.error} label="Loading spending over time" />
      )}
      <MoreLink to={paths.spendingOverTime(period)} label={`Each ${word}`} />
    </Card>
  )
}

/** One sentence: the period on screen against what the ones before it usually came to. */
function UsualLine({
  compare,
  isCurrent,
}: {
  compare: PeriodAgainstUsual | null
  isCurrent: boolean
}) {
  if (!compare) return null
  const gap = compare.spentCents - compare.usualCents
  // A period still running can only be compared once it has passed the usual.
  if (isCurrent && gap <= 0) {
    return (
      <p style={{ fontSize: 14 }}>
        <strong>
          <Money cents={compare.spentCents} />
        </strong>{' '}
        so far, of a usual <Money cents={compare.usualCents} />.
      </p>
    )
  }
  if (gap === 0) {
    return (
      <p style={{ fontSize: 14 }}>
        Right at the usual <Money cents={compare.usualCents} />.
      </p>
    )
  }
  return (
    <p style={{ fontSize: 14 }}>
      <strong>
        <Money cents={Math.abs(gap)} />
      </strong>{' '}
      {gap > 0 ? 'more' : 'less'} than the usual <Money cents={compare.usualCents} />.
    </p>
  )
}

export function MerchantsCard({ period, budget }: { period: number; budget: Budget }) {
  const { settings } = useApp()
  const word = periodWord(settings.period.kind)
  const merchants = useAction('top_merchants', { offset: period, limit: MERCHANTS_SHOWN })
  return (
    <Card static="list" label="Top merchants" className="stack-sm">
      <SectionHead icon="moneyOut" title="Where the most went" />
      <MerchantsBody merchants={merchants.data} error={merchants.error} budget={budget} />
      <MoreLink
        to={paths.topMerchants(period)}
        label={`Top merchants, ${periodDistance(period, word).toLowerCase()}`}
      />
    </Card>
  )
}

/** The biggest merchant's share of all spending, then the top few as bars. */
function MerchantsBody({
  merchants,
  error,
  budget,
}: {
  merchants: Merchants | undefined
  error: unknown
  budget: Budget
}) {
  if (!merchants) return <LoadingOrError error={error} label="Loading top merchants" />
  const top = merchants[0]
  if (!top) return <p className="empty">No spending at a merchant in this period yet.</p>
  // Capped, as a refund elsewhere can leave all spending under one merchant's.
  const share = Math.min(100, Math.round(shareOf(top.spentCents, budget.totals.spentCents)))
  const visits = top.count === 1 ? '1 visit' : `${top.count} visits`
  return (
    <>
      <p style={{ fontSize: 14 }}>
        <strong>{top.merchant}</strong> took {share}% of all spending, over {visits}.
      </p>
      <MerchantRows merchants={merchants} />
    </>
  )
}
