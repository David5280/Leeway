// Debts and payoff, a section of Wealth: what the cards cost in interest,
// each card's and loan's terms, and how fast each strategy clears them.
// The card plan each paycheck follows is under Plan, linked first so the
// two never feel like separate places.

import { LinkRows } from '../components/LinkRows'
import { Shell } from '../components/Shell'
import { paths } from '../routes'
import { DebtsSection } from './plan/Debts'
import { WEALTH_SECTIONS } from './wealth/sections'

export function DebtsPage() {
  return (
    <Shell sections={WEALTH_SECTIONS}>
      <h1>Debts</h1>
      <LinkRows
        label="Your card plan"
        rows={[
          {
            to: paths.cardPayoff(),
            label: 'Paying off your cards',
            icon: 'card',
            detail: 'The plan each paycheck follows, and when each card is clear',
          },
        ]}
      />
      <DebtsSection />
    </Shell>
  )
}
