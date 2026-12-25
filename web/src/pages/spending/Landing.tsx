// Where spending lands, on This month: for the current period, what will be
// spent by the end at this pace against the one spending limit (the paycheck
// plan's, or the budgets' before a plan is kept), drawn as one bar (spent so
// far, then the rest still to come, with the limit's tick), naming the
// categories heading past their own budgets. Under it, spending day by day
// against the same limit. The words open the math, each budget listed
// (lib/drills/limit.ts); the chart reads under a finger. A past period has
// nothing left to land, and with neither a plan nor a budget there is nothing
// to land against, so both show the pace card alone (widgets/Pace.tsx).

import type { Budget } from '../../api/client'
import { useAction } from '../../api/hooks'
import { steadyAt } from '../../components/charts/pace'
import { PaceChart } from '../../components/charts/PaceChart'
import { Card } from '../../components/design/Card'
import { KeyFigure } from '../../components/design/KeyFigure'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { Progress } from '../../components/ui'
import { useApp } from '../../lib/app'
import { limitLandingDrill } from '../../lib/drills/limit'
import { dayLabel, periodWord } from '../../lib/format'
import { LIMIT_WORDS, limitPeriod, passedOn, type SpendingLimit } from '../../lib/spendingLimit'
import { PaceCard } from '../../widgets/Pace'
import { categoryForecasts, forecastInsight } from './forecast'

/** The landing card for the period `offset` back (0 is now), or the pace card where nothing lands. */
export function LandingCard({ budget, offset }: { budget: Budget; offset: number }) {
  const limit = useAction('get_spending_limit', {}, { enabled: offset === 0 })
  if (offset !== 0) return <PaceCard budget={budget} offset={offset} />
  // The lead above says it is loading, or why it could not be read.
  if (limit.data === undefined) return null
  if (limit.data === null) return <PaceCard budget={budget} offset={offset} />
  return <LimitLanding limit={limit.data} budget={budget} />
}

/** Where spending lands by the end of the limit's period, with each day so far under it. */
function LimitLanding({ limit, budget }: { limit: SpendingLimit; budget: Budget }) {
  const { money, settings } = useApp()
  const { by, limitCents, spentCents, projectedCents: lands } = limit
  const over = lands > limitCents
  const scale = Math.max(lands, limitCents, 1)
  const { yours } = LIMIT_WORDS[by]
  return (
    <Card
      drill={limitLandingDrill(limit, budget, money)}
      below={<DayByDay limit={limit} />}
      label="Where your spending lands"
      className="stack-sm"
    >
      <SectionHead
        icon="pace"
        title={`Where this ${limitPeriod(by, periodWord(settings.period.kind))} lands`}
      />
      <KeyFigure
        label="At this pace you'll spend near"
        cents={lands}
        tone={over ? 'warn' : undefined}
        caption={
          <>
            <b>
              <Money cents={Math.abs(lands - limitCents)} /> {over ? 'past' : 'inside'}
            </b>{' '}
            {yours}. {forecastInsight(categoryForecasts(budget))}
          </>
        }
      />
      <Progress
        thick
        percent={(spentCents / scale) * 100}
        reserved={(Math.max(0, lands - spentCents) / scale) * 100}
        marker={(limitCents / scale) * 100}
        color={over ? 'var(--warn)' : 'var(--place, var(--accent))'}
        aria-label={`Spent ${money(spentCents)}, landing near ${money(lands)} of ${money(limitCents)}`}
      />
    </Card>
  )
}

/** Each day so far against a steady pace to the limit, anything past it in red. */
function DayByDay({ limit }: { limit: SpendingLimit }) {
  const { by, limitCents, projectedCents } = limit
  return (
    <div className="stack-sm">
      <strong>Day by day</strong>
      <DaySentence limit={limit} />
      <PaceChart
        pace={{ ...limit, budgetCents: limitCents, projectedCents }}
        isCurrent
        name={`Spending against ${LIMIT_WORDS[by].yours}`}
        limitName={LIMIT_WORDS[by].name}
      />
    </div>
  )
}

/** The day it passed the limit, or how what is spent compares with a steady pace. */
function DaySentence({ limit }: { limit: SpendingLimit }) {
  const { settings } = useApp()
  const { by, limitCents, spentCents, cumulative, days } = limit
  const passed = passedOn(limit)
  if (passed) {
    return (
      <p className="small">
        You went past {LIMIT_WORDS[by].yours} on {dayLabel(passed, settings.locale)}.
      </p>
    )
  }
  const gap = spentCents - steadyAt(limitCents, cumulative.length - 1, days)
  return (
    <p className="small">
      You&apos;ve spent{' '}
      <span className={gap > 0 ? 'warn strong' : 'good strong'}>
        <Money cents={Math.abs(gap)} /> {gap > 0 ? 'more' : 'less'} than a steady pace
      </span>{' '}
      would by today.
    </p>
  )
}
