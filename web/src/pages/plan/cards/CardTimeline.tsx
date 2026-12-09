// When each card is clear under the chosen plan, in the order it is paid off:
// a bar for its months, drawn against a faint track for how long Minimums
// only would take, so how much sooner the plan gets there shows at a glance.
// Every bar shares one scale. The words beside each bar say the same, so the
// bars themselves are hidden from screen readers. Tapping it opens how the
// months and the interest are worked out (lib/drills/cardTimeline.ts).

import type { CSSProperties } from 'react'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { useApp } from '../../../lib/app'
import { cardTimelineDrill } from '../../../lib/drills/cardTimeline'
import { durationText } from '../text'
import {
  cardTimeline,
  clearWords,
  debtFreeWords,
  monthsShare,
  PLAN_WORDS,
  type PlanOption,
  type TimelineRow,
} from './planText'

/** How the chosen plan compares with Minimums only for one card, or null when it says nothing new. */
function againstMinimums(row: TimelineRow, minimumsChosen: boolean): string | null {
  if (minimumsChosen) return null
  if (row.minimumMonths === null && row.debt.months !== null) return 'Minimums only never clears it'
  if (row.soonerMonths === 0) return null
  return `${durationText(row.soonerMonths)} sooner than Minimums only`
}

function TimelineBar({ row, scale }: { row: TimelineRow; scale: number }) {
  const width = (months: number | null): CSSProperties =>
    ({ '--w': `${Math.round(monthsShare(months, scale) * 1000) / 10}%` }) as CSSProperties
  return (
    <span className="payoff-track" aria-hidden="true">
      <span className="payoff-slow" style={width(row.minimumMonths)} />
      <span className="payoff-fast" style={width(row.debt.months)} />
    </span>
  )
}

/** Each card's row: its interest, its bar, and when it is clear against Minimums only. */
function TimelineRows({
  rows,
  scale,
  minimumsChosen,
}: {
  rows: TimelineRow[]
  scale: number
  minimumsChosen: boolean
}) {
  const { locale } = useApp().settings
  return (
    <ul className="payoff-rows">
      {rows.map((row) => {
        const compare = againstMinimums(row, minimumsChosen)
        return (
          <li key={row.debt.id} className="payoff-row">
            <span className="payoff-name">{row.debt.name}</span>
            <span className="small">
              <Money cents={row.debt.interestCents} tone="neutral" /> interest
            </span>
            <TimelineBar row={row} scale={scale} />
            <span className="small muted">
              {clearWords(row.debt, locale)}
              {compare && <span className="payoff-sooner">, {compare}</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

export function CardTimeline({ option, minimums }: { option: PlanOption; minimums: PlanOption }) {
  const { locale } = useApp().settings
  const { rows, scale } = cardTimeline(option, minimums)
  if (rows.length === 0) return null
  const { label: name, about } = PLAN_WORDS[option.cardPlan]
  const minimumsChosen = option.cardPlan === 'minimums'
  const drill = cardTimelineDrill(option, {
    plan: name,
    about,
    debtFree: debtFreeWords(option, locale),
    clear: (debt) => clearWords(debt, locale),
  })
  return (
    // The rows sit below the card's button, as a list of their own.
    <Card
      drill={drill}
      below={<TimelineRows rows={rows} scale={scale} minimumsChosen={minimumsChosen} />}
      label="When each card is clear"
      className="stack-sm"
    >
      <SectionHead icon="loan" title="When each card is clear" />
      <span className="small muted">
        {minimumsChosen
          ? `Under ${name}, in the order each card is paid off.`
          : `Under ${name}. The faint track is how long Minimums only would take.`}
      </span>
    </Card>
  )
}
