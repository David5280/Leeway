// Where this period lands, on This month. For the current period with
// budgets: where the budgets land by its end at this pace against what they
// hold, drawn as one bar (spent so far, then the rest still to come, with the
// budget's tick) under a line naming the categories heading past their
// budget. Under it, spending day by day: against the paycheck plan while one
// is kept (PlanPace.tsx), else the flexible spending pace. The words open
// the math, each budget listed (lib/drills/forecast.ts); the chart reads
// under a finger. A past period has nothing left to land, and a period with
// no budget has nothing to land against, so both show the pace card alone
// (widgets/Pace.tsx).

import type { ReactNode } from 'react'
import type { Budget } from '../../api/client'
import { useAction } from '../../api/hooks'
import { PaceChart } from '../../components/charts/PaceChart'
import { Card } from '../../components/design/Card'
import { KeyFigure } from '../../components/design/KeyFigure'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { Progress } from '../../components/ui'
import { useApp } from '../../lib/app'
import { forecastDrill } from '../../lib/drills/forecast'
import { periodWord } from '../../lib/format'
import { followedNames, followedText, PaceCard } from '../../widgets/Pace'
import { PlanPace } from './PlanPace'
import { categoryForecasts, forecastInsight, type CategoryForecast } from './forecast'

/** The landing card for the period `offset` back (0 is now), or the pace card where nothing lands. */
export function LandingCard({ budget, offset }: { budget: Budget; offset: number }) {
  const list = categoryForecasts(budget)
  if (offset !== 0 || list.length === 0) return <PaceCard budget={budget} offset={offset} />
  return <BudgetsLanding budget={budget} list={list} />
}

/** Where the current period's budgets land, with spending day by day under the button. */
function BudgetsLanding({ budget, list }: { budget: Budget; list: CategoryForecast[] }) {
  const { money, settings } = useApp()
  const dayByDay = useDayByDay(budget)
  const { budgetedCents, budgetedSpentCents, projectedBudgetedCents: lands } = budget.totals
  const over = lands > budgetedCents
  const scale = Math.max(lands, budgetedCents, 1)
  return (
    <Card
      drill={forecastDrill(budget, list, money)}
      below={dayByDay}
      label="Where your budgets land"
      className="stack-sm"
    >
      <SectionHead icon="pace" title={`Where this ${periodWord(settings.period.kind)} lands`} />
      <KeyFigure
        label="Your budgets land near"
        cents={lands}
        tone={over ? 'warn' : undefined}
        caption={
          <>
            Of <Money cents={budgetedCents} /> budgeted,{' '}
            {over ? (
              <b>
                <Money cents={lands - budgetedCents} /> over
              </b>
            ) : (
              <b>
                <Money cents={budgetedCents - lands} /> to spare
              </b>
            )}
            . {forecastInsight(list, money)}
          </>
        }
      />
      <Progress
        thick
        percent={(budgetedSpentCents / scale) * 100}
        reserved={(Math.max(0, lands - budgetedSpentCents) / scale) * 100}
        marker={(budgetedCents / scale) * 100}
        color={over ? 'var(--warn)' : 'var(--place, var(--accent))'}
        aria-label={`Spent ${money(budgetedSpentCents)}, landing near ${money(lands)} of ${money(budgetedCents)}`}
      />
    </Card>
  )
}

/**
 * Spending so far by day: against the paycheck plan, or against the flexible
 * budgets without one. Undefined while there is no chart to draw.
 */
function useDayByDay(budget: Budget): ReactNode {
  const plan = useAction('get_plan_spending')
  const pace = useAction('get_spending_pace', { offset: 0 })
  if (plan.data) return <PlanPace plan={plan.data} />
  const followed = followedNames(budget, pace.data)
  // Nothing until it is known whether a plan is kept, so one chart never swaps for the other.
  if (plan.isPending || !pace.data || followed.length === 0) return undefined
  return (
    <div className="stack-sm">
      <span className="small muted" title={followed.join(', ')}>
        Flexible spending, day by day: {followedText(followed)}
      </span>
      <PaceChart pace={pace.data} isCurrent />
    </div>
  )
}
