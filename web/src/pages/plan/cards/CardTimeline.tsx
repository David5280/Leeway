// When each card is paid off under the chosen plan, in the order it is paid
// off: the month, a bar for its months against the card that takes longest,
// and the interest it costs until then, with what this paycheck sends under
// the list. The words beside each bar say the same, so the bars themselves
// are hidden from screen readers. Tapping it opens how the months and the
// interest are worked out (lib/drills/cardTimeline.ts).

import type { CSSProperties } from 'react'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { useApp } from '../../../lib/app'
import { cardTimelineDrill } from '../../../lib/drills/cardTimeline'
import {
  debtFreeWords,
  paidOffWords,
  payoffShares,
  paycheckWords,
  planWords,
  type MoneyPlan,
  type PlanOption,
} from './planText'

/** Each card's row: its name and month, its bar, and its interest until then. */
export function PayoffRows({ option }: { option: PlanOption }) {
  const { locale } = useApp().settings
  const shares = payoffShares(option)
  return (
    <ul className="payoff-rows">
      {option.outlook.debts.map((debt) => {
        const width = { '--w': `${Math.round(shares.get(debt.id)! * 1000) / 10}%` } as CSSProperties
        return (
          <li key={debt.id} className="payoff-row">
            <span className="payoff-name">{debt.name}</span>
            <span className="payoff-month">{paidOffWords(debt, locale)}</span>
            <span className="payoff-track" aria-hidden="true">
              <span className="payoff-fast" style={width} />
            </span>
            <span className="small muted">
              <Money cents={debt.interestCents} tone="neutral" /> interest until then
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** How the months and the interest are worked out, in the page's own words; Home opens it too. */
export function useTimelineDrill(plan: MoneyPlan, option: PlanOption) {
  const { settings, money } = useApp()
  const { label, about } = planWords(option.cardPlan, plan.choice, money)
  return cardTimelineDrill(option, {
    plan: label,
    about,
    debtFree: debtFreeWords(option, settings.locale),
    paidOff: (debt) => `Paid off ${paidOffWords(debt, settings.locale)}`,
  })
}

export function CardTimeline({ plan, option }: { plan: MoneyPlan; option: PlanOption }) {
  const { money } = useApp()
  const drill = useTimelineDrill(plan, option)
  if (option.outlook.debts.length === 0) return null
  return (
    // The rows sit below the card's button, as a list of their own.
    <Card
      drill={drill}
      below={
        <>
          <PayoffRows option={option} />
          <span className="small muted">{paycheckWords(option, money)}</span>
        </>
      }
      label="When each card is paid off"
      className="stack-sm"
    >
      <SectionHead icon="loan" title="When each card is paid off" />
    </Card>
  )
}
