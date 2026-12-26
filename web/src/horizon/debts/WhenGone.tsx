// Each debt's own line under the drawing, on the same months: a bar from now
// until it is gone, with the month, its rate and what it costs until then. One
// that runs past the months drawn fades out at the end.

import type { CSSProperties } from 'react'
import type { DebtPlans } from '../../api/client'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { monthYear } from '../../lib/format'
import { percentText } from '../../lib/money'
import type { DebtRow } from './payoff'
import { shadeOf } from './shade'

export function WhenGone({
  rows,
  span,
  missing,
}: {
  rows: DebtRow[]
  /** The months the bars are drawn over. */
  span: number
  /** Debts with no rate or payment yet, so no end can be worked out. */
  missing: DebtPlans['needsDetails']
}) {
  if (rows.length === 0 && missing.length === 0) return null
  return (
    <section className="hz-wide" aria-labelledby="gone">
      <h2 id="gone">When each is gone</h2>
      <ul className="hz-gone">
        {rows.map((row) => (
          <Row key={row.id} row={row} span={span} />
        ))}
        {missing.map(({ id, name }) => (
          <li key={id}>
            <strong>{name}</strong>
            <span className="hz-gone-about">Add its rate and payment below to see its date.</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Row({
  row: { name, owedCents, aprBps, months, goneIn, interestCents, place },
  span,
}: {
  row: DebtRow
  span: number
}) {
  const { locale } = useApp().settings
  const beyond = months === null || months > span
  const bar: CSSProperties = {
    width: beyond ? '100%' : `${(months / span) * 100}%`,
    ...(place !== null && { opacity: shadeOf(place) }),
  }
  return (
    <li>
      <strong>{name}</strong>
      <span className="hz-gone-date">{goneWords(months, goneIn, locale)}</span>
      <span className="hz-gone-about">
        <Money cents={owedCents} /> at {percentText(aprBps / 100, locale)},{' '}
        <Money cents={interestCents} /> of interest until then
        {place === null && ', on its own schedule'}
      </span>
      <span className="hz-gone-track" aria-hidden="true">
        <span
          className={`hz-bar ${place === null ? 'hz-bills' : 'hz-owe'}${beyond ? ' hz-beyond' : ''}`}
          style={bar}
        />
      </span>
    </li>
  )
}

function goneWords(months: number | null, goneIn: string | null, locale: string): string {
  if (goneIn === null) return 'Never at this pace'
  return months === 0 ? 'Paid off today' : monthYear(goneIn, locale)
}
