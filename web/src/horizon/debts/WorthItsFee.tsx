// "Is it worth its fee?": a card's yearly fee beside the credits it gave back
// since, and what that leaves to pay for holding it, while there is still time
// to change cards before the next. One block for each card with such a fee,
// and none without.

import { useId } from 'react'
import { plural } from '../../../../server/src/lib/words'
import type { Output } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { longDate, shortDate } from '../../lib/format'
import { SideRow } from './SideRow'

type YearFee = Output<'get_card_year_fees'>[number]

export function WorthItsFee() {
  const cards = useAction('get_card_year_fees').data ?? []
  return cards.map((card) => <WorthIt key={card.accountId} card={card} />)
}

function WorthIt({ card }: { card: YearFee }) {
  const title = useId()
  return (
    <section className="hz-wide hz-lately" aria-labelledby={title}>
      <div>
        <h2 id={title}>Is {card.accountName} worth its fee?</h2>
        <p className="hz-lately-said">
          <strong>
            <CostWords card={card} />
          </strong>
        </p>
        <HowItCame card={card} />
        <BeforeTheNext card={card} />
      </div>
      <FeeAndCredits card={card} />
    </section>
  )
}

/** What the last year of holding it came to. */
function CostWords({ card: { costCents, creditsCents } }: { card: YearFee }) {
  if (costCents <= 0) return 'Its credits covered the fee'
  return (
    <>
      It cost you <Money cents={costCents} />
      {creditsCents > 0 ? ' after its credits' : ', with no credits back'}
    </>
  )
}

function HowItCame({ card: { feeCents, beforeCents, paidOn, creditsCents } }: { card: YearFee }) {
  const { locale } = useApp().settings
  const rose = beforeCents !== null && feeCents > beforeCents
  return (
    <p>
      You paid <Money cents={feeCents} /> on {longDate(paidOn, locale)}
      {rose && (
        <>
          , up from <Money cents={beforeCents} /> the year before
        </>
      )}
      {creditsCents > 0 && (
        <>
          , and have had <Money cents={creditsCents} /> back in credits since
        </>
      )}
      .
    </p>
  )
}

/** When the next one comes, and what to do by then if the rest of the card is not worth it. */
function BeforeTheNext({ card: { nextOn, costCents } }: { card: YearFee }) {
  const { locale } = useApp().settings
  return (
    <p className="hz-lately-next">
      The next fee comes around {longDate(nextOn, locale)}.
      {costCents > 0 && (
        <>
          {' '}
          If its points and perks aren’t worth <Money cents={costCents} /> a year to you, ask the
          bank before then about a card with no yearly fee.
        </>
      )}
    </p>
  )
}

/** The fee and each credit on one scale. */
function FeeAndCredits({ card: { feeCents, credits } }: { card: YearFee }) {
  const { locale } = useApp().settings
  const most = Math.max(feeCents, ...credits.map((credit) => credit.totalCents))
  return (
    <div>
      <ul className="hz-side">
        <SideRow name="The fee" cents={feeCents} most={most} tone="hz-owe" />
        {credits.map(({ name, totalCents, count, lastOn }) => (
          <SideRow key={name} name={name} cents={totalCents} most={most} tone="hz-save">
            {count === 1 ? 'Once' : plural(count, 'time')}, last on {shortDate(lastOn, locale)}
          </SideRow>
        ))}
      </ul>
      <p className="hz-hint">
        Your bank doesn’t send points, lounge visits or credits you haven’t used, so they aren’t
        here.
      </p>
    </div>
  )
}
