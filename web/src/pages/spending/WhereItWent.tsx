// Spending's "Where it went": the period's spending as one strip of category
// colors, each part as wide as its share, then the parts by name with their
// share and amount, under a line on how concentrated it is. The card opens
// what was spent, category by category (lib/drills/budget.ts). It shows
// nothing until something has gone out. While a limit runs, the lead draws
// that same strip, so whether it is usual for the owner takes its place
// (BesideUsual.tsx).

import type { Budget } from '../../api/client'
import { ShareRows, ShareStrip } from '../../components/charts/ShareStrip'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { SectionHead } from '../../components/design/SectionHead'
import { soFarBesideUsual } from '../../lib/againstUsual'
import { useApp } from '../../lib/app'
import { spentDrill } from '../../lib/drills/budget'
import { periodLabel, periodWord } from '../../lib/format'
import { BesideUsual } from './BesideUsual'
import { sharesInsight, spendingShares } from './shares'

export function WhereItWent({ budget }: { budget: Budget }) {
  const current = budget.period.offset === 0
  const limit = useAction('get_spending_limit', {}, { enabled: current })
  const lately = useAction('get_spending_lately', {}, { enabled: current })
  if (!current || limit.data === null) return <Shares budget={budget} />
  const soFar = lately.data && soFarBesideUsual(lately.data)
  return soFar ? <BesideUsual soFar={soFar} budget={budget} /> : null
}

function Shares({ budget }: { budget: Budget }) {
  const { settings } = useApp()
  const shares = spendingShares(budget)
  if (shares.length === 0) return null
  const current = spentDrill(budget, periodWord(settings.period.kind))
  // A past period is named, not counted in days; "this" period's comparisons and link do not fit it.
  const label = periodLabel(budget.period.start, budget.period.end, settings.locale)
  const drill =
    budget.period.offset === 0
      ? current
      : {
          ...current,
          title: `Spent in ${label}`,
          subtitle: undefined,
          usual: undefined,
          more: undefined,
        }
  return (
    <Card drill={drill} label="Where it went" className="stack-sm">
      <SectionHead icon="moneyOut" title="Where it went" />
      <p className="small muted">{sharesInsight(shares)}</p>
      <ShareStrip parts={shares} />
      <ShareRows parts={shares} />
    </Card>
  )
}
