// One stretch's bar on Paycheck by paycheck, drawn against the same scale as
// the others so paychecks compare at a glance: what is due (bills, then
// what to set aside) and what is left, green. A paycheck that falls short
// fills to its own size with what it covers, and the part due beyond it
// shows red. Before payday it is what is due alone. Decorative: the row's
// words give the same figures.

import type { CSSProperties } from 'react'
import type { Stretch } from './paychecks'

type Part = 'bills' | 'aside' | 'left' | 'short'

/** The bar's parts, in order, each as cents. */
export function barParts(stretch: Stretch): [Part, number][] {
  const { billsCents, setAsideCents, payCents, leftCents } = stretch
  if (payCents === null || leftCents === null) {
    return [
      ['bills', billsCents],
      ['aside', setAsideCents],
    ]
  }
  if (leftCents < 0) {
    // Bills come first out of the paycheck, then what to set aside, then the shortfall.
    const bills = Math.min(billsCents, payCents)
    return [
      ['bills', bills],
      ['aside', Math.min(setAsideCents, payCents - bills)],
      ['short', -leftCents],
    ]
  }
  return [
    ['bills', billsCents],
    ['aside', setAsideCents],
    ['left', leftCents],
  ]
}

export function PaycheckBar({ stretch, scale }: { stretch: Stretch; scale: number }) {
  return (
    <span className="paycheck-bar" aria-hidden="true">
      {barParts(stretch)
        .filter(([, cents]) => cents > 0)
        .map(([part, cents]) => (
          <span
            key={part}
            className={`paycheck-part paycheck-${part}`}
            style={{ '--w': `${(cents / scale) * 100}%` } as CSSProperties}
          />
        ))}
    </span>
  )
}
