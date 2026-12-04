// Spending's "Where it went": the period's spending as one strip of category
// colors, each part as wide as its share, then the parts by name with their
// share and amount, under a line on how concentrated it is. The card opens
// what was spent, category by category (lib/drills/budget.ts). It shows
// nothing until something has gone out.

import type { CSSProperties } from 'react'
import type { Budget } from '../../api/client'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { useApp } from '../../lib/app'
import { spentDrill } from '../../lib/drills/budget'
import { periodLabel, periodWord } from '../../lib/format'
import { percentText, sharesInsight, spendingShares } from './shares'

export function WhereItWent({ budget }: { budget: Budget }) {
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
      <span className="share-strip" aria-hidden="true">
        {shares.map((share) => (
          <span
            key={share.key}
            className="share-part"
            style={{ '--c': share.color, flexGrow: share.cents } as CSSProperties}
          />
        ))}
      </span>
      <span className="share-rows">
        {shares.map((share) => (
          <span key={share.key} className="share-row">
            <span
              className="share-dot"
              style={{ '--c': share.color } as CSSProperties}
              aria-hidden="true"
            />
            <span className="grow ellipsis">{share.label}</span>
            <span className="small muted share-percent">{percentText(share.part)}</span>
            <Money cents={share.cents} />
          </span>
        ))}
      </span>
    </Card>
  )
}
