// A few amounts already tried beside a slider, each with what it leads to, so
// what the next dollar buys shows at a glance. A press sets the slider to one,
// and a second press lets go of it.

import type { ReactNode } from 'react'
import { Money } from '../components/design/Money'

export interface Try {
  cents: number
  /** What it leads to, in a few words. */
  leadsTo: ReactNode
}

export function Tries({
  label,
  tries,
  way,
  picked,
  onPick,
}: {
  /** What the amounts are for, for a screen reader. */
  label: string
  tries: Try[]
  /** Said after each amount: "$100 more". */
  way: 'more' | 'less'
  /** The amount the slider stands at. */
  picked: number
  onPick: (cents: number) => void
}) {
  return (
    <ul className="hz-tries" aria-label={label}>
      {tries.map(({ cents, leadsTo }) => (
        <li key={cents}>
          <button
            type="button"
            className="hz-job"
            aria-pressed={cents === picked}
            onClick={() => onPick(cents === picked ? 0 : cents)}
          >
            <span className="hz-job-name">
              <Money cents={cents} /> {way}
            </span>
            <span className="hz-job-state">{leadsTo}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
