// The last twelve months of whatever is looked at: the bars, how the month
// under the finger stands beside them, and what can be done with it.

import { useState, type ReactNode } from 'react'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { WIDE } from '../Page'
import { MonthBars } from './MonthBars'
import { MonthReadout } from './MonthReadout'
import { wayOf, type Totals } from './monthTotals'
import './activity.css'

export function Months({
  totals,
  opensOn,
  children,
}: {
  totals: Totals
  /** The first day of the month looked at until the owner picks another; the running one for null. */
  opensOn: string | null
  /** What can be done with the month looked at, by its first day. */
  children: (month: string) => ReactNode
}) {
  const wide = useMediaQuery(WIDE)
  const { months, averageMonth } = totals
  const [looked, setLooked] = useState<number | null>(null)
  const opened = months.findIndex((month) => month.start === opensOn)
  const picked = looked ?? (opened >= 0 ? opened : months.length - 1)
  const month = months[picked]!
  const way = wayOf(totals)
  return (
    <>
      <MonthReadout month={month} average={averageMonth} way={way} />
      <section className="hz-wide" aria-labelledby="months">
        <h2 id="months">Month by month</h2>
        {averageMonth && <p className="hz-hint">The dashed line is an average month.</p>}
        <MonthBars totals={totals} way={way} picked={picked} wide={wide} onPick={setLooked} />
        {children(month.start)}
      </section>
    </>
  )
}
