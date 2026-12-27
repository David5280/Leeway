// A line for a bill or subscription usually paid on another day than the one
// it is due here, as the due date may be the wrong one. Nothing for the rest.

import { plural } from '../../../../server/src/lib/words'
import { useAction } from '../../api/hooks'

export function UsualDay({ billId }: { billId: string }) {
  const off = useAction('get_bill_days').data?.find((one) => one.billId === billId)?.daysOff
  if (off === undefined) return null
  return (
    <span className="small">
      Usually paid {plural(Math.abs(off), 'day')} {off < 0 ? 'before' : 'after'} this due date
    </span>
  )
}
