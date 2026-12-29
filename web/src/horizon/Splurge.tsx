// "Try a splurge": what buying something would really cost, said once and
// plainly. It names what gives way, and what that does to the date the cards
// are paid off, then leaves the choice to the owner. It is firm only when the
// money is not there before payday. One that takes more than fun money is also
// shown on a store's payment plan (SplurgeOverTime.tsx).

import { useId, useState } from 'react'
import { Money } from '../components/design/Money'
import { WayToPay } from '../components/WayToPay'
import { useApp } from '../lib/app'
import { parseMoney, shortDate } from '../lib/format'
import { LEAST_TO_SPREAD_CENTS } from '../lib/payOverTime'
import { Moved } from './Moved'
import { SplurgeOverTime } from './SplurgeOverTime'
import { paysDifferently, type Choice, type Horizon, type Outcome } from './outcome'

export function Splurge({
  horizon,
  outcome,
  choice,
  onChoice,
  onReset,
}: {
  horizon: Horizon
  outcome: Outcome
  choice: Choice
  onChoice: (change: Partial<Choice>) => void
  onReset: () => void
}) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const reset = () => {
    setTyped('')
    onReset()
  }
  return (
    <div className="hz-splurge">
      <label htmlFor={id}>Want to buy something?</label>
      <input
        id={id}
        inputMode="decimal"
        placeholder="600"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value)
          onChoice({ splurgeCents: Math.max(0, parseMoney(event.target.value) ?? 0) })
        }}
      />
      {outcome.changed && (
        <button type="button" className="hz-button" onClick={reset}>
          Back to the plan
        </button>
      )}
      {choice.splurgeCents > 0 && (
        <p role="status" className="hz-price">
          <Price horizon={horizon} outcome={outcome} />{' '}
          {outcome.share.splurge.beyondCents === 0 && <WayToPay cents={choice.splurgeCents} />}
        </p>
      )}
      {worthSpreading(outcome, choice.splurgeCents) && (
        <SplurgeOverTime horizon={horizon} cents={choice.splurgeCents} />
      )}
    </div>
  )
}

/** Whether a payment plan is worth a look: a price big enough, that takes more than fun money. */
const worthSpreading = ({ share: { splurge } }: Outcome, cents: number): boolean =>
  cents >= LEAST_TO_SPREAD_CENTS &&
  splurge.beyondCents + splurge.fromSavingsCents + splurge.fromCardsCents > 0

/** The true price of a splurge: where its money comes from, and what that moves. */
function Price({ horizon, outcome }: { horizon: Horizon; outcome: Outcome }) {
  const { settings } = useApp()
  const { splurge, funCents } = outcome.share
  const payday = shortDate(horizon.payday.nextPayday, settings.locale)
  if (splurge.beyondCents > 0) {
    return (
      <>
        <strong>Not before {payday}.</strong> It is <Money cents={splurge.beyondCents} /> more than
        you have once bills, payments due and essentials are covered.
      </>
    )
  }
  const plansCents = splurge.fromSavingsCents + splurge.fromCardsCents
  if (plansCents === 0) {
    return (
      <>
        <strong>Go for it.</strong> Your spare money covers it and nothing else moves.{' '}
        <Money cents={funCents} /> is left for fun until {payday}.
      </>
    )
  }
  return (
    <>
      Fun money covers <Money cents={splurge.fromFunCents + splurge.fromUnplannedCents} /> of it.
      The other{' '}
      <strong>
        <Money cents={plansCents} />
      </strong>{' '}
      comes from your {placesWords(splurge.fromSavingsCents > 0, splurge.fromCardsCents > 0)}.{' '}
      {/* Once the card payment has changed, the headline says this. */}
      {!paysDifferently(outcome) && <Moved horizon={horizon} outcome={outcome} />} Your call.
    </>
  )
}

const placesWords = (savings: boolean, cards: boolean): string =>
  [savings && 'savings', cards && 'debt payment'].filter(Boolean).join(' and ')
