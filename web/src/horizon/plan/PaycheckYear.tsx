// The next year of paychecks side by side, each as tall as what it brings:
// what it leaves free at the bottom, so the ones with room stand out along one
// line, then its bills and everyday spending. One that falls short hangs below
// the line by what it lacks. Moving along it reads each one out.

import { useId, useState } from 'react'
import { listed } from '../../../../server/src/lib/words'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate, shortMonth } from '../../lib/format'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { Legend, type LegendEntry } from '../Legend'
import { WIDE } from '../Page'
import { place } from '../picture/scale'
import { Scrubber } from '../picture/Scrubber'
import { PaycheckColumns } from './PaycheckColumns'
import {
  expectedCosts,
  helpOf,
  roomiest,
  type PaycheckYearData,
  type YearBill,
  type YearPaycheck,
} from './yearAhead'

const HEIGHT = { wide: 230, narrow: 190 }
/** Bills named before the rest are only counted. */
const NAMED = 2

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
        {one ? <About paycheck={one} year={year} /> : <Summary year={year} />}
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
      <Unsaved costs={expectedCosts(year)} />
    </section>
  )
}

/** The costs that came a year ago with nothing put by for them, already in the drawing above. */
function Unsaved({ costs }: { costs: YearBill[] }) {
  const { locale } = useApp().settings
  if (costs.length === 0) return null
  return (
    <div className="hz-hint">
      Expected again from last year, with nothing saved yet:
      <ul className="hz-unsaved">
        {costs.map(({ name, date, amountCents }) => (
          <li key={`${name} ${date}`}>
            {name}, <Money cents={amountCents} /> around {shortDate(date, locale)}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What the year comes to, and the paycheck to wait for with anything big. */
function Summary({ year }: { year: PaycheckYearData }) {
  const { locale } = useApp().settings
  const best = roomiest(year)
  const months = year.extraMonths.map((month) => shortMonth(month, locale))
  return (
    <>
      {year.freeCents > 0 ? (
        <>
          Bills and everyday spending leave about{' '}
          <strong className="hz-tone-save">
            <Money cents={year.freeCents} />
          </strong>{' '}
          free over the year.
        </>
      ) : (
        <>
          Bills and everyday spending take{' '}
          <strong className="hz-tone-owe">
            <Money cents={-year.freeCents} />
          </strong>{' '}
          more than your paychecks bring over the year.
        </>
      )}
      {best && (
        <>
          {' '}
          For anything big soon, the {shortDate(best.payday, locale)} paycheck has the most room:{' '}
          <Money cents={best.cents} />.
        </>
      )}
      {months.length > 0 && (
        <>
          {' '}
          {listed(months)} {months.length === 1 ? 'brings' : 'bring'} an extra paycheck.
        </>
      )}
    </>
  )
}

/** One paycheck: what it leaves, what is due from it, and who helps when it falls short. */
function About({ paycheck, year }: { paycheck: YearPaycheck; year: PaycheckYearData }) {
  const { locale } = useApp().settings
  const { payday, bills, billsCents, freeCents } = paycheck
  const { keepsCents, helpedCents, missingCents } = helpOf(year, paycheck)
  const names = bills.slice(0, NAMED).map((bill) => bill.name)
  const more = bills.length - names.length
  return (
    <>
      <strong>{shortDate(payday, locale)}:</strong>{' '}
      {freeCents >= 0 ? (
        <>
          <strong className="hz-tone-save">
            <Money cents={freeCents} />
          </strong>{' '}
          free.
        </>
      ) : (
        <>
          <strong className="hz-tone-owe">
            <Money cents={-freeCents} />
          </strong>{' '}
          short on its own.
        </>
      )}{' '}
      {bills.length === 0 ? (
        'Nothing is due from it.'
      ) : (
        <>
          <Money cents={billsCents} /> goes to{' '}
          {listed(more > 0 ? [...names, `${more} more`] : names)}.
        </>
      )}
      {keepsCents > 0 && (
        <>
          {' '}
          It keeps <Money cents={keepsCents} /> for a later one that falls short.
        </>
      )}
      {helpedCents > 0 && (
        <>
          {' '}
          Earlier paychecks keep <Money cents={helpedCents} /> for it.
        </>
      )}
      {missingCents > 0 && (
        <>
          {' '}
          <Money cents={missingCents} /> is still to find.
        </>
      )}
    </>
  )
}
