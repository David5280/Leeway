// The card payoff page's lead: what carrying the cards costs a month in
// interest, and when that stops, then each card with its balance drawn
// against all the cards owe, the part carried over from its last statement
// shaded in it (what keeps new charges paying interest, carriedText.ts), its
// rate and its own interest a month. A pencil by each name renames the card
// in place (CardName.tsx). Every figure is the server's own: interest from
// get_card_interest, the same the Accounts screen uses, and what each card
// carried and the date it is paid off from plan_debt_payoff.
// Tapping it opens the interest added up card by card (lib/drills/cardInterest.ts).

import type { CSSProperties } from 'react'
import { useAction } from '../../../api/hooks'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { useApp } from '../../../lib/app'
import { cardsCostDrill } from '../../../lib/drills/cardInterest'
import { monthYear } from '../../../lib/format'
import { percentText } from '../../../lib/money'
import { CardName } from './CardName'
import { carriedById, carriedPart, carriedWords, stopsWords } from './carriedText'
import { balanceShares, type CostCard } from './planText'

/** A width as a percent, to a tenth. */
const percentOf = (part: number) => `${Math.round(part * 1000) / 10}%`

/**
 * One card: its name (renamed in place) and balance, a bar for its share of
 * what the cards owe with the carried part shaded, then why it charges
 * interest, its rate and its interest a month.
 */
function CostRow({
  card,
  share,
  carriedCents,
}: {
  card: CostCard
  share: number
  carriedCents: number | undefined
}) {
  const { settings, exact } = useApp()
  const width = { '--w': percentOf(share) } as CSSProperties
  const carried = { width: percentOf(carriedPart(carriedCents ?? 0, card.balanceCents)) }
  const why = carriedWords(carriedCents, exact)
  return (
    <li className="cost-row">
      <CardName id={card.id} name={card.name} />
      <Money cents={card.balanceCents} tone="neutral" />
      <span className="payoff-track" aria-hidden="true">
        <span className="payoff-fast" style={width}>
          <span className="payoff-carried" style={carried} />
        </span>
      </span>
      {why && <span className="small">{why}</span>}
      <span className="small muted">
        {card.aprPercent === null ? (
          'Add its APR to see its interest'
        ) : (
          <>
            {percentText(card.aprPercent, settings.locale)} rate
            {/* One charging none says so above ("Nothing carried over"), never "$0 a month". */}
            {card.monthlyInterestCents! > 0 && (
              <>
                {' · '}
                <Money cents={card.monthlyInterestCents!} tone="neutral" /> a month in interest
              </>
            )}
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
  const owing = (total?.cards.length ?? 0) > 0
  // The same read as the Shortcuts and Move to savings, so it is shared; only once a card owes.
  const plans = useAction('plan_debt_payoff', {}, { enabled: owing })
  if (!total || !owing) return null
  const shares = balanceShares(total.cards)
  const carried = carriedById(plans.data)
  const debtFree = plans.data?.yourPlan?.debtFreeDate
  const stops = stopsWords(carried, debtFree ? monthYear(debtFree, settings.locale) : null)
  return (
    <Card
      drill={cardsCostDrill(total, settings.locale, money)}
      below={
        <ul className="payoff-rows" aria-label="Each card">
          {total.cards.map((card) => (
            <CostRow
              key={card.id}
              card={card}
              share={shares.get(card.id)!}
              carriedCents={carried.get(card.id)}
            />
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
      {stops && <span className="small muted">{stops}</span>}
    </Card>
  )
}
