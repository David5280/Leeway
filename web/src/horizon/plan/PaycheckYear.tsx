// The next year of paychecks side by side, each as tall as what it brings:
// what it leaves free at the bottom, so the ones with room stand out along one
// line, then its bills and everyday spending. One that falls short hangs below
// the line by what it lacks. Moving along it reads each one out.

import { useId, useState } from 'react'
import { useAction } from '../../api/hooks'
import { AboutPaycheck, UnsavedCosts, YearSummary } from '../../components/PaycheckYearWords'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { expectedCosts, type PaycheckYearData } from '../../lib/yearAhead'
import { Legend, type LegendEntry } from '../Legend'
import { WIDE } from '../Page'
import { place } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { PaycheckColumns } from './PaycheckColumns'

const HEIGHT = { wide: 230, narrow: 190 }
const TONES = { up: 'hz-tone-save', down: 'hz-tone-owe' }

/** What the colors are, and nothing the drawing does not hold. */
const legendOf = ({ paychecks }: PaycheckYearData): LegendEntry[] => [
  ['free', 'Free'],
  ['bills', 'Bills'],
  ['everyday', 'Everyday'],
  ...(paychecks.some((one) => one.freeCents < 0) ? [['owe', 'Short'] as const] : []),
]

export function PaycheckYear() {
  const { data } = useAction('get_paycheck_year')
  // One paycheck is no year to compare.
  if (!data?.year || data.year.paychecks.length < 2) return null
  return <Year year={data.year} />
}

function Year({ year }: { year: PaycheckYearData }) {
  const title = useId()
  const wide = useMediaQuery(WIDE)
  const { settings } = useApp()
  const [picked, setPicked] = useState<number | null>(null)
  const { paychecks } = year
  const one = picked === null ? null : paychecks[picked]!
  const last = paychecks.length - 1
  const height = wide ? HEIGHT.wide : HEIGHT.narrow
  return (
    <section className="hz-pay-year" aria-labelledby={title}>
      <h2 id={title}>Your next year of paychecks</h2>
      <p className="hz-pay-said" aria-live="polite">
        {one ? (
          <AboutPaycheck paycheck={one} year={year} tones={TONES} />
        ) : (
          <YearSummary year={year} tones={TONES} />
        )}
      </p>
      <div className="hz-hint">
        <Legend entries={legendOf(year)} />
      </div>
      <Scrubber
        label="The paycheck to look at"
        valueText={shortDate(paychecks[picked ?? 0]!.payday, settings.locale)}
        value={picked ?? 0}
        most={last}
        height={height}
        valueAt={(across, width) =>
          Math.min(last, Math.floor(place(across, 0, width, 0, paychecks.length)))
        }
        onChange={setPicked}
      >
        {(width) => <PaycheckColumns year={year} picked={picked} width={width} height={height} />}
      </Scrubber>
      <div className="hz-hint">
        <UnsavedCosts costs={expectedCosts(year)} />
      </div>
    </section>
  )
}
