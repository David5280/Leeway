// The card interest the banks actually charged, month by month over the past
// year: the cost the plans above are trying to bring down, made visible. Each
// month is a bar against the year's average, with what the cards cost a month
// at today's balances beside it. Tapping it opens the math behind the average
// (lib/drills/interestPaid.ts). Left out when no interest was charged.

import { useAction } from '../../../api/hooks'
import { PeriodBars } from '../../../components/charts/PeriodBars'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { useApp } from '../../../lib/app'
import { averageInterestCents, interestPaidDrill } from '../../../lib/drills/interestPaid'
import { periodBarLabel } from '../../../lib/format'

export function InterestPaid() {
  const { money } = useApp()
  const interest = useAction('get_card_interest')
  const paid = interest.data?.paid
  if (!paid || paid.totalCents === 0) return null
  const averageCents = averageInterestCents(paid)
  const bars = paid.months.map((month, i) => ({
    label: periodBarLabel(month.month, 'monthly'),
    cents: month.cents,
    // The newest month is still running, so it is drawn as filling up.
    current: i === paid.months.length - 1,
  }))
  const nowCents = interest.data!.monthlyInterestCents
  return (
    <Card
      drill={interestPaidDrill(paid, nowCents, money)}
      below={
        <PeriodBars
          label="Card interest by month"
          bars={bars}
          budgetCents={averageCents}
          levelName="Average"
        />
      }
      label="Interest you've paid"
      className="stack-sm"
    >
      <SectionHead
        icon="card"
        title="Interest you've paid"
        aside={<Money cents={paid.totalCents} tone="warn" />}
      />
      <p className="small">
        Your cards charged <Money cents={paid.totalCents} /> in interest over the past year, about{' '}
        <Money cents={averageCents} /> a month.
        {nowCents > 0 && (
          <>
            {' '}
            At today&apos;s balances they cost about <Money cents={nowCents} /> a month.
          </>
        )}
      </p>
    </Card>
  )
}
