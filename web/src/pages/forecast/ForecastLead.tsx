// What Forecast leads with: where the budgets land by the period's end at
// this pace, against what they hold, drawn as one bar (spent so far, then the
// rest still to come, with the budget's tick), under a line naming the
// categories heading past their budget. The card opens the math.

import type { Budget } from '../../api/client'
import { Card } from '../../components/design/Card'
import { KeyFigure } from '../../components/design/KeyFigure'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { Progress } from '../../components/ui'
import { useApp } from '../../lib/app'
import { forecastDrill } from '../../lib/drills/forecast'
import { forecastInsight, type CategoryForecast } from './forecast'

export function ForecastLead({ budget, list }: { budget: Budget; list: CategoryForecast[] }) {
  const { money } = useApp()
  const { budgetedCents, budgetedSpentCents, projectedBudgetedCents: lands } = budget.totals
  const over = lands > budgetedCents
  const scale = Math.max(lands, budgetedCents, 1)
  return (
    <Card
      drill={forecastDrill(budget, list, money)}
      label="Where your budgets land"
      className="stack-sm"
    >
      <SectionHead icon="pace" title="By the end of this period" />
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
