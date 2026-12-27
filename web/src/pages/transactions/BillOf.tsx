// The bill a transaction pays, as one more fact in its sheet that opens the
// bill, or a way to track it as one when it pays none yet.

import { Link } from 'react-router-dom'
import { useAction } from '../../api/hooks'
import { Icon } from '../../components/ui'
import { paths } from '../../routes'

const useBillOf = (id: string) => useAction('bill_of_transaction', { id }).data

export function BillFact({ id }: { id: string }) {
  const bill = useBillOf(id)
  if (!bill) return null
  return (
    <div>
      <dt>Pays</dt>
      <dd>
        <Link to={paths.bills(bill.id)} className="linkbtn">
          {bill.name}
        </Link>
      </dd>
    </div>
  )
}

/** Offered once the server says the transaction pays no bill, never while that is not known. */
export function TrackAsBill({ id, onTrack }: { id: string; onTrack: () => void }) {
  if (useBillOf(id) !== null) return null
  return (
    <button type="button" className="btn sheet-rule" onClick={onTrack}>
      <Icon name="calendar" size={16} />
      <span>Track as a bill…</span>
    </button>
  )
}
