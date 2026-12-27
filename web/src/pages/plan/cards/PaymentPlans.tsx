// "0% payment plans": purchases a card lets the owner pay off in monthly parts
// at no interest. The bank says nothing of them, so Leeway asks when a card's
// minimum gives one away, and lets any purchase be marked as one. Each shows
// how far along it is and when it ends. Not there with nothing to show or mark.

import { useState, type FormEvent } from 'react'
import { plural } from '../../../../../server/src/lib/words'
import type { Output } from '../../../api/client'
import { useAction, useActionMutation } from '../../../api/hooks'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { ErrorNote } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { monthYear, shortDate } from '../../../lib/format'
import { planOf, PlanQuestion } from './PlanQuestion'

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
    <Card static="list" label="0% payment plans" className="stack-sm payment-plans">
      <h2>0% payment plans</h2>
      <p className="small muted">
        A purchase you pay off a part a month costs no interest, so paying it early saves nothing.
        Leeway asks only for its month and sends the rest where it does more.
      </p>
      {asking && <PlanQuestion purchase={asking} />}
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
          <button type="button" className="linkbtn tap" onClick={() => setMarking(true)}>
            Mark a purchase as on one
          </button>
        ))}
    </Card>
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
      <div className="plan-months">
        <p>
          <strong>{name}</strong>, <Money cents={amountCents} /> on {cardName}
        </p>
        <div
          className="plan-bar"
          role="img"
          aria-label={`${asked} of ${plural(months, 'payment')} asked for`}
        >
          {Array.from({ length: months }, (_, month) => (
            <span key={month} className={month < asked ? 'is-asked' : undefined} />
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
        className="linkbtn tap"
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
    <form className="mark-plan" onSubmit={submit}>
      <fieldset>
        <legend>Which purchase?</legend>
        <div className="plan-purchases">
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
          className="input num"
          type="number"
          inputMode="numeric"
          required
          min={2}
          max={60}
          value={months}
          onChange={(event) => setMonths(event.target.value)}
        />
      </label>
      <button type="submit" className="btn primary" disabled={add.isPending}>
        Mark it
      </button>
      <ErrorNote error={add.error} />
    </form>
  )
}
