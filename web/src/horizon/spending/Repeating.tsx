// What repeats, as what it comes to in a year, which a monthly price hides.
// One opens to show where it stands and what life without it would do for the
// debt, the owner's list and retirement. Cancelling is the owner's, with the
// company: Leeway only shows what it is worth.

import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Bill } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { billStatus } from '../../pages/plan/text'
import { paths } from '../../routes'
import type { Horizon } from '../outcome'
import { Freed } from './Freed'

const MONTHS = 12
const aYear = (bill: Pick<Bill, 'monthlyCents'>) => bill.monthlyCents * MONTHS

export function Repeating({ horizon }: { horizon: Horizon | undefined }) {
  const { data } = useAction('list_bills')
  const [open, setOpen] = useState<string | null>(null)
  if (!data || data.bills.length === 0) return null
  const bills = [...data.bills].sort((a, b) => b.monthlyCents - a.monthlyCents)
  const most = Math.max(1, aYear(bills[0]!))
  return (
    <section className="hz-block" aria-labelledby="repeats">
      <h2 id="repeats">
        What repeats costs you <Money cents={data.monthlyCents * MONTHS} /> a year
      </h2>
      <p className="hz-hint">Press one to see what you’d gain without it.</p>
      <ul className="hz-categories">
        {bills.map((bill) => (
          <Repeat
            key={bill.id}
            bill={bill}
            most={most}
            open={open === bill.id}
            onOpen={() => setOpen(open === bill.id ? null : bill.id)}
            horizon={horizon}
          />
        ))}
      </ul>
      <Link to={paths.bills()} className="hz-link">
        Change them, or see charges Leeway found
      </Link>
    </section>
  )
}

function Repeat({
  bill,
  most,
  open,
  onOpen,
  horizon,
}: {
  bill: Bill
  most: number
  open: boolean
  onOpen: () => void
  horizon: Horizon | undefined
}) {
  const { settings } = useApp()
  const details = useId()
  const status = billStatus(bill, settings.locale)
  return (
    <li className="hz-everyday">
      <button
        type="button"
        className="hz-category"
        aria-expanded={open}
        aria-controls={details}
        onClick={onOpen}
      >
        <span className="hz-category-name">{bill.name}</span>
        <strong>
          <Money cents={aYear(bill)} />
        </strong>
        <span className="hz-gauge" aria-hidden="true">
          <span className="hz-bar" style={{ width: `${(aYear(bill) / most) * 100}%` }} />
        </span>
        <small className={status.tone === 'over' ? 'hz-tone-owe' : undefined}>{status.text}</small>
      </button>
      <div id={details} hidden={!open}>
        {open && horizon && (
          <p className="hz-trim">
            <span>
              <Freed horizon={horizon} monthlyCents={bill.monthlyCents} />
            </span>
          </p>
        )}
      </div>
    </li>
  )
}
