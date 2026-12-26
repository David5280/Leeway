// How the last paycheck closed: what it left to spend, and how that went.

import type { CloseOut } from '../../api/client'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { periodLabel } from '../../lib/format'

export function LastPaycheck({ closeOut }: { closeOut: CloseOut }) {
  const { settings } = useApp()
  const { start, end, spentCents, budgetedCents, leftoverCents } = closeOut
  const over = leftoverCents < 0
  const longest = Math.max(1, spentCents, budgetedCents)
  const width = (cents: number) => `${(Math.max(0, cents) / longest) * 100}%`
  return (
    <section className="hz-block" aria-labelledby="last-paycheck">
      <h2 id="last-paycheck">Your last paycheck ended</h2>
      <p className="hz-ended">
        <strong className={over ? 'hz-tone-owe' : 'hz-tone-save'}>
          <Money cents={Math.abs(leftoverCents)} /> {over ? 'past its plan' : 'to spare'}
        </strong>
      </p>
      <span className="hz-gauge" aria-hidden="true">
        <span className="hz-bar hz-everyday" style={{ width: width(spentCents) }} />
        <span className="hz-usual" style={{ left: width(budgetedCents) }} />
      </span>
      <p className="hz-hint">
        <Money cents={spentCents} /> spent of the <Money cents={budgetedCents} /> it had for
        spending, {periodLabel(start, end, settings.locale)}.
      </p>
    </section>
  )
}
