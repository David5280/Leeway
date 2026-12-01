// What credit card balances cost in interest, in dollars a month (the math is
// the server's own, cardInterest.ts): on a card's page, its interest, or a
// one-field way to add the APR that figure needs; on the Accounts screen, a
// line under the credit cards with the total a month, worded the same as the
// one atop Plan, Debts (CardsCostSentence). Interest applies only to a balance
// carried past the due date, so the wording always frames it as the cost of
// carrying the balance.

import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Account } from '../../api/client'
import { useActionMutation } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { ErrorNote } from '../../components/ui'
import { cardInterest, cardInterestTotal, type CardInterestTotal } from '../../lib/accounts'
import { useApp } from '../../lib/app'
import { cardInterestDrill } from '../../lib/drills/cardInterest'
import { parseRate } from '../../lib/format'
import { percentText } from '../../lib/money'
import { paths } from '../../routes'

/** On a card's page: what its balance costs a month, or a way to add its APR. Nothing once paid off. */
export function InterestCard({ account }: { account: Account }) {
  const { settings } = useApp()
  const card = cardInterest(account)
  if (!card) return null
  if (card.aprPercent === null) return <AddApr account={account} />
  const drill = cardInterestDrill(card, settings.locale)
  return (
    <Card drill={drill} label="Interest on this card" className="stack-sm">
      <p style={{ fontSize: 17 }}>
        {card.aprPercent === 0 ? (
          'No interest at 0% APR'
        ) : (
          <>
            If you carry this balance, about{' '}
            <Money cents={card.monthlyInterestCents} className="mid-number" /> a month in interest
          </>
        )}
      </p>
      <span className="small muted">
        On <Money cents={card.balanceCents} /> owed, at{' '}
        {percentText(card.aprPercent, settings.locale)} APR
        {account.aprFromBank && ', from your bank'}.
      </span>
    </Card>
  )
}

/** The gentle prompt where the interest would show, with the one field it needs. */
function AddApr({ account }: { account: Account }) {
  const [rate, setRate] = useState('')
  const save = useActionMutation('update_account')
  const aprPercent = parseRate(rate)

  function submit(event: FormEvent) {
    event.preventDefault()
    // Save stays disabled until the rate parses, so aprPercent is a number here.
    save.mutate({ id: account.id, aprPercent: aprPercent! })
  }

  return (
    <Card static="form" label="Add this card's APR" className="stack-sm">
      <p className="small">Add this card&apos;s APR to see what the balance costs you.</p>
      <form className="row wrap" style={{ gap: 8 }} onSubmit={submit} aria-label="Card APR">
        <label className="small muted row" style={{ gap: 6 }}>
          <input
            className="input num"
            style={{ width: 96 }}
            inputMode="decimal"
            aria-label="APR"
            placeholder="24.99"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
          />
          % APR
        </label>
        <button type="submit" className="btn" disabled={aprPercent === null || save.isPending}>
          Save
        </button>
      </form>
      <span className="small muted">It&apos;s on your statement, often near the end.</span>
      <ErrorNote error={save.error} />
    </Card>
  )
}

/**
 * Under the credit cards on the Accounts screen: the interest they cost a
 * month, leading to Plan, Debts. Cards with no APR are named by count, or,
 * when none has one, the line asks for them. Nothing when no card owes.
 */
export function CardsInterestLine({ accounts }: { accounts: readonly Account[] }) {
  const total = cardInterestTotal(accounts)
  if (total.cards.length === 0) return null
  return (
    <Link to={paths.debts()} className="group-note small muted">
      {/* One run of text, so the link's flex box wraps it as a sentence, not word by word. */}
      <span>
        {total.missingApr === total.cards.length ? (
          "Add your cards' APRs to see what their balances cost you."
        ) : (
          <CardsCostSentence total={total} />
        )}
      </span>
    </Link>
  )
}

/**
 * What carrying the cards' balances costs a month, as one sentence, for the
 * Accounts line and Plan, Debts alike, so the two never word it apart. The
 * total counts only cards with an APR, so the rest are named by count rather
 * than quietly left out. For a total with at least one APR known.
 */
export function CardsCostSentence({
  total,
  figureClassName,
}: {
  total: CardInterestTotal
  /** How the dollar figure is drawn, such as larger atop Plan, Debts. */
  figureClassName?: string
}) {
  const { cards, monthlyInterestCents, missingApr } = total
  const balances = cards.length === 1 ? 'this balance' : 'these balances'
  return (
    <>
      Carrying {balances} costs about{' '}
      <Money cents={monthlyInterestCents} className={figureClassName} /> a month in interest
      {missingApr > 0 &&
        `, not counting ${missingApr} ${missingApr === 1 ? 'card' : 'cards'} with no APR yet`}
      .
    </>
  )
}
