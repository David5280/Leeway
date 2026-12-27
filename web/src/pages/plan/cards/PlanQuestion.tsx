// Asks whether a purchase is on a 0% payment plan, when a card's minimum adds
// up as if one were. The bank never says, a match can be chance, and the
// answer changes where money goes today, so it is asked on Home as well as
// beside the plans on Paying off your debts, in the current look and the new one.

import type { Output } from '../../../api/client'
import { useAction, useActionMutation } from '../../../api/hooks'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { ErrorNote } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { shortDate } from '../../../lib/format'
import './zeroPlans.css'

type Plans = Output<'list_payment_plans'>
type Purchase = Plans['purchases'][number]

/** What marks a purchase as on a plan. */
export const planOf = ({ accountId, name, amountCents, date }: Purchase, months: number) => ({
  ...{ accountId, name, amountCents, months },
  startedOn: date,
})

export function PlanQuestion({ purchase }: { purchase: NonNullable<Plans['asking']> }) {
  const { settings } = useApp()
  const add = useActionMutation('add_payment_plan')
  const refuse = useActionMutation('refuse_payment_plan')
  const { transactionId, name, cardName, amountCents, months, date } = purchase
  const busy = add.isPending || refuse.isPending
  return (
    <div className="plan-question">
      <p>
        <strong>
          Is your <Money cents={amountCents} /> at {name} on a {months} month 0% plan?
        </strong>
        <br />
        You bought it on {shortDate(date, settings.locale)}, and the minimum payment on {cardName}{' '}
        adds up as if it were. If it is, less has to go to that card now.
      </p>
      <div className="plan-question-answers">
        <button
          type="button"
          className="btn primary"
          disabled={busy}
          onClick={() => add.mutate(planOf(purchase, months))}
        >
          Yes, it is
        </button>
        <button
          type="button"
          className="linkbtn tap"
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

/** The question on Home, under the move it could change; nothing while there is none. */
export function PlanQuestionOnHome() {
  const { data } = useAction('list_payment_plans')
  if (!data?.asking) return null
  return (
    <Card static="form" label="A question about your plan">
      <PlanQuestion purchase={data.asking} />
    </Card>
  )
}
