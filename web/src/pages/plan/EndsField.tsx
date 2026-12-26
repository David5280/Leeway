// When a bill ends, for a car loan or a payment plan: any day at or after its
// last payment. Under it is what that leaves to pay, so a day a little off
// shows at once.

import { useId } from 'react'
import { dueBetween } from '../../../../server/src/lib/schedule'
import { plural } from '../../../../server/src/lib/words'
import { Money } from '../../components/design/Money'
import { Setting } from '../../components/ui'
import { useApp } from '../../lib/app'
import { longDate } from '../../lib/format'
import type { BillFields } from './BillForm'

export function EndsField({
  fields,
  amountCents,
  nextDueDate,
  onChange,
}: {
  fields: Pick<BillFields, 'anchorDate' | 'cadence' | 'lastDueOn'>
  /** What each payment is, as typed; nothing while it is not an amount. */
  amountCents: number | null
  /** The next one not paid yet. */
  nextDueDate: string
  onChange: (lastDueOn: string | null) => void
}) {
  const hint = useId()
  return (
    <>
      <Setting
        label="Last payment"
        hint="For a loan or a plan that ends. Empty if it goes on"
        hintId={hint}
      >
        <input
          className="input"
          type="date"
          aria-label="Last payment"
          aria-describedby={hint}
          style={{ width: 'auto' }}
          min={fields.anchorDate}
          value={fields.lastDueOn ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
        />
      </Setting>
      {fields.lastDueOn && (
        <LeftToPay
          dates={dueBetween(fields, nextDueDate, fields.lastDueOn)}
          amountCents={amountCents}
        />
      )}
    </>
  )
}

/** How many payments are left, what they come to, and the day of the last. */
function LeftToPay({ dates, amountCents }: { dates: string[]; amountCents: number | null }) {
  const { settings } = useApp()
  const last = dates.at(-1)
  return (
    <p className="small muted" role="status">
      {last ? (
        <>
          {plural(dates.length, 'payment')} left
          {amountCents !== null && (
            <>
              , <Money cents={dates.length * amountCents} /> in all
            </>
          )}
          . The last is due {longDate(last, settings.locale)}.
        </>
      ) : (
        'Nothing is left to pay, so it counts nowhere from here on.'
      )}
    </p>
  )
}
