// "0% payment plans": purchases a card lets the owner pay off in monthly parts
// at no interest. The bank says nothing of them, so Leeway asks when a card's
// minimum gives one away, and lets any purchase be marked as one. Each shows
// how far along it is and when it ends. Not there with nothing to show or mark.

import { useState, type FormEvent } from 'react'
import { plural } from '../../../../server/src/lib/words'
import type { Output } from '../../api/client'
import { useAction, useActionMutation } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { ErrorNote } from '../../components/ui'
import { useApp } from '../../lib/app'
import { monthYear, shortDate } from '../../lib/format'

type Plans = Output<'list_payment_plans'>
type Plan = Plans['plans'][number]
type Purchase = Plans['purchases'][number]

const FIRST_GUESS_MONTHS = 12

export function PaymentPlans() {
  const { data } = useAction('list_payment_plans')
  const [marking, setMarking] = useState(false)
  if (!data) return null
  const { plans, asking, purchases } = data
  if (plans.length === 0 && purchases.length === 0) return null
  return (
    <section className="hz-wide hz-loans" aria-labelledby="zero-plans">
      <h2 id="zero-plans">0% payment plans</h2>
      <p className="hz-hint">
        A purchase you pay off a part a month costs no interest, so paying it early saves nothing.
        Leeway asks only for its month and sends the rest where it does more.
      </p>
      {asking && <IsItOne purchase={asking} />}
      {plans.length > 0 && (
        <ul>
          {plans.map((plan) => (
            <li key={plan.id}>
              <Running plan={plan} />
            </li>
          ))}
        </ul>
      )}
      {purchases.length > 0 &&
        (marking ? (
          <MarkOne purchases={purchases} onDone={() => setMarking(false)} />
        ) : (
          <button type="button" className="hz-link" onClick={() => setMarking(true)}>
            Mark a purchase as on one
          </button>
        ))}
    </section>
  )
}

/** What marks a purchase as on a plan. */
const planOf = ({ accountId, name, amountCents, date }: Purchase, months: number) => ({
  ...{ accountId, name, amountCents, months },
  startedOn: date,
})

/** Asks about the purchase a card's minimum gives away; a match can be chance. */
function IsItOne({ purchase }: { purchase: NonNullable<Plans['asking']> }) {
  const { settings } = useApp()
  const add = useActionMutation('add_payment_plan')
  const refuse = useActionMutation('refuse_payment_plan')
  const { transactionId, name, cardName, amountCents, months, date } = purchase
  const busy = add.isPending || refuse.isPending
  return (
    <div className="hz-ask-plan">
      <p>
        <strong>
          Is your <Money cents={amountCents} /> at {name} on a {months} month 0% plan?
        </strong>
        <br />
        You bought it on {shortDate(date, settings.locale)}, and the minimum payment on {cardName}{' '}
        adds up as if it were.
      </p>
      <div className="hz-ask-plan-answers">
        <button
          type="button"
          className="hz-button"
          disabled={busy}
          onClick={() => add.mutate(planOf(purchase, months))}
        >
          Yes, it is
        </button>
        <button
          type="button"
          className="hz-link"
          disabled={busy}
          onClick={() => refuse.mutate({ transactionId })}
        >
          No, it isn’t
        </button>
      </div>
      <ErrorNote error={add.error ?? refuse.error} />
    </div>
  )
}

/** One plan: a part for each month, the ones asked for so far filled, and what is left. */
function Running({ plan }: { plan: Plan }) {
  const { settings } = useApp()
  const remove = useActionMutation('remove_payment_plan')
  const { id, name, cardName, amountCents, months, monthlyCents, paymentsLeft, laterCents } = plan
  const asked = months - paymentsLeft
  return (
    <>
      <div className="hz-plan-months">
        <p>
          <strong>{name}</strong>, <Money cents={amountCents} /> on {cardName}
        </p>
        <div
          className="hz-months hz-save"
          role="img"
          aria-label={`${asked} of ${plural(months, 'payment')} asked for`}
        >
          {Array.from({ length: months }, (_, month) => (
            <span key={month} className={month < asked ? 'hz-asked' : undefined} />
          ))}
        </div>
        <p>
          <strong>
            <Money cents={monthlyCents} /> a month
          </strong>
          , with <Money cents={laterCents} /> to go in {plural(paymentsLeft, 'more payment')}
          {plan.lastDueOn && `, the last in ${monthYear(plan.lastDueOn, settings.locale)}`}.
        </p>
      </div>
      <button
        type="button"
        className="hz-link"
        disabled={remove.isPending}
        onClick={() => remove.mutate({ id })}
      >
        Not on a plan
      </button>
      <ErrorNote error={remove.error} />
    </>
  )
}

/** Marks a purchase as on a plan, by picking it and saying how many months. */
function MarkOne({ purchases, onDone }: { purchases: Purchase[]; onDone: () => void }) {
  const { settings } = useApp()
  const [picked, setPicked] = useState(purchases[0]!.transactionId)
  const [months, setMonths] = useState(String(FIRST_GUESS_MONTHS))
  const add = useActionMutation('add_payment_plan')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const purchase = purchases.find((one) => one.transactionId === picked) ?? purchases[0]!
    add.mutate(planOf(purchase, Number(months)), { onSuccess: onDone })
  }
  return (
    <form className="hz-mark-plan" onSubmit={submit}>
      <fieldset>
        <legend>Which purchase?</legend>
        <div className="hz-purchases">
          {purchases.map(({ transactionId, name, amountCents, date }) => (
            <label key={transactionId}>
              <input
                type="radio"
                name="purchase"
                checked={picked === transactionId}
                onChange={() => setPicked(transactionId)}
              />
              <span>
                <Money cents={amountCents} /> at {name}, {shortDate(date, settings.locale)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Months
        <input
          type="number"
          inputMode="numeric"
          required
          min={2}
          max={60}
          value={months}
          onChange={(event) => setMonths(event.target.value)}
        />
      </label>
      <button type="submit" className="hz-button" disabled={add.isPending}>
        Mark it
      </button>
      <ErrorNote error={add.error} />
    </form>
  )
}
