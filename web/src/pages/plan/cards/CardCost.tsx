// The card payoff page's lead: what carrying the cards costs a month in
// interest, then each card with its balance drawn against all the cards owe,
// its rate and its own interest a month. A pencil by each name renames the
// card in place (CardName.tsx). Every figure is the server's own
// (get_card_interest), the same the Accounts screen and Plan, Debts use.
// Tapping it opens the interest added up card by card (lib/drills/cardInterest.ts).

import type { CSSProperties } from 'react'
import { useAction } from '../../../api/hooks'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { useApp } from '../../../lib/app'
import { cardsCostDrill } from '../../../lib/drills/cardInterest'
import { percentText } from '../../../lib/money'
import { CardName } from './CardName'
import { balanceShares, type CostCard } from './planText'

/** One card: its name (renamed in place) and balance, a bar for its share of what the cards owe, then its rate and interest. */
function CostRow({ card, share }: { card: CostCard; share: number }) {
  const { settings } = useApp()
  const width = { '--w': `${Math.round(share * 1000) / 10}%` } as CSSProperties
  return (
    <li className="cost-row">
      <CardName id={card.id} name={card.name} />
      <Money cents={card.balanceCents} tone="neutral" />
      <span className="payoff-track" aria-hidden="true">
        <span className="payoff-fast" style={width} />
      </span>
      <span className="small muted">
        {card.aprPercent === null ? (
          'Add its APR to see its interest'
        ) : (
          <>
            {percentText(card.aprPercent, settings.locale)} rate ·{' '}
            <Money cents={card.monthlyInterestCents!} tone="neutral" /> a month in interest
          </>
        )}
      </span>
    </li>
  )
}

export function CardCost() {
  const { settings, money } = useApp()
  const interest = useAction('get_card_interest')
  const total = interest.data
  if (!total || total.cards.length === 0) return null
  const shares = balanceShares(total.cards)
  return (
    <Card
      drill={cardsCostDrill(total, settings.locale, money)}
      below={
        <ul className="payoff-rows" aria-label="Each card">
          {total.cards.map((card) => (
            <CostRow key={card.id} card={card} share={shares.get(card.id)!} />
          ))}
        </ul>
      }
      label="What your cards cost"
      className="stack-sm"
    >
      <span className="small muted">Your cards cost you</span>
      <span className="cost-lead">
        <Money cents={total.monthlyInterestCents} size="xl" tone="neutral" />
        <span className="muted"> a month in interest</span>
      </span>
    </Card>
  )
}
