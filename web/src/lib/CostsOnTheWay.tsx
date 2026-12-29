// The yearly costs a debt-free date has already taken out, so the owner can see
// what it holds: each with its amount and the month it is paid from. Said the
// same wherever that date is explained. Nothing with none on the way.

import type { YearlyCost } from '../../../server/src/domain/retirement/freeMoney'
import { Money } from '../components/design/Money'
import { useDoneDate } from './useDoneDate'

export function CostsOnTheWay({ costs, today }: { costs: YearlyCost[]; today: string }) {
  const doneDate = useDoneDate(today)
  return costs.map(({ name, amountCents, inMonths }) => (
    <span key={name}>
      This date counts <Money cents={amountCents} /> for {name} in {doneDate(inMonths)}.{' '}
    </span>
  ))
}
