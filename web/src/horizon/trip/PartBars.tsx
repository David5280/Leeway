// What each part of a trip cost as bars on one scale, with a mark at what was
// planned for it when there is a budget.

import type { TripDetail } from '../../api/client'
import { Money } from '../../components/design/Money'
import { TRIP_PART_NAMES } from '../../lib/trips'

const PARTS = ['travel', 'stay', 'food', 'activities'] as const

export function PartBars({ trip: { spentByPart, budget } }: { trip: TripDetail }) {
  const rows = PARTS.map((part) => ({
    part,
    spentCents: spentByPart[part],
    plannedCents: budget?.plannedByPart[part] ?? null,
  }))
  const most = Math.max(1, ...rows.flatMap((row) => [row.spentCents, row.plannedCents ?? 0]))
  const across = (cents: number) => `${(cents / most) * 100}%`
  return (
    <ul className="hz-bars">
      {rows.map(({ part, spentCents, plannedCents }) => (
        <li key={part}>
          <span>{TRIP_PART_NAMES[part]}</span>
          <span className="hz-gauge" aria-hidden="true">
            <span
              className={`hz-bar ${plannedCents !== null && spentCents > plannedCents ? 'hz-owe' : 'hz-fun'}`}
              style={{ width: across(spentCents) }}
            />
            {plannedCents !== null && (
              <span className="hz-usual" style={{ left: across(plannedCents) }} />
            )}
          </span>
          <strong>
            <Money cents={spentCents} />
          </strong>
          {plannedCents !== null && (
            <span className="visually-hidden">
              of <Money cents={plannedCents} /> planned
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}
