// Beside Home's lead figure once the spending limit is passed: where the
// money went, so the owner sees what took it past rather than only how far.
// The same bar Spending leads with (components/LimitBar.tsx). The figure
// beside it never waits on this read, and a failed one leaves the figure alone.

import { useAction } from '../api/hooks'
import { LimitBar } from '../components/LimitBar'
import { Money } from '../components/design/Money'

export function LeewayOver() {
  const { data: limit } = useAction('get_spending_limit')
  if (!limit) return null
  return (
    <span className="leeway-sources">
      <span className="small muted">
        Where the <Money cents={limit.spentCents} /> went
      </span>
      <LimitBar limit={limit} />
    </span>
  )
}
