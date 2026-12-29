// The next year of paychecks in words, for Plan in both looks: what the year
// comes to, one paycheck of it, and the yearly costs nothing is saved for.
// Each look passes the classes it colors money free and money short with.

import { listed } from '../../../server/src/lib/words'
import { useApp } from '../lib/app'
import { shortDate, shortMonth } from '../lib/format'
import {
  helpOf,
  roomiest,
  type PaycheckYearData,
  type YearBill,
  type YearPaycheck,
} from '../lib/yearAhead'
import { Money } from './design/Money'

export interface YearTones {
  up: string
  down: string
}

/** Bills named before the rest are only counted. */
const NAMED = 2

/** The yearly costs found with nothing put by for them, already in the drawing above. */
export function UnsavedCosts({ costs }: { costs: YearBill[] }) {
  const { locale } = useApp().settings
  if (costs.length === 0) return null
  return (
    <>
      Yearly costs likely to come back, with nothing saved yet:
      <ul className="unsaved-costs">
        {costs.map(({ name, date, amountCents }) => (
          <li key={`${name} ${date}`}>
            {name}, <Money cents={amountCents} /> around {shortDate(date, locale)}
          </li>
        ))}
      </ul>
    </>
  )
}

/** What the year comes to, and the paycheck to wait for with anything big. */
export function YearSummary({ year, tones }: { year: PaycheckYearData; tones: YearTones }) {
  const { locale } = useApp().settings
  const best = roomiest(year)
  const months = year.extraMonths.map((month) => shortMonth(month, locale))
  return (
    <>
      {year.freeCents > 0 ? (
        <>
          Bills and everyday spending leave about{' '}
          <strong className={tones.up}>
            <Money cents={year.freeCents} />
          </strong>{' '}
          free over the year.
        </>
      ) : (
        <>
          Bills and everyday spending take{' '}
          <strong className={tones.down}>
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
export function AboutPaycheck({
  paycheck,
  year,
  tones,
}: {
  paycheck: YearPaycheck
  year: PaycheckYearData
  tones: YearTones
}) {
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
          <strong className={tones.up}>
            <Money cents={freeCents} />
          </strong>{' '}
          free.
        </>
      ) : (
        <>
          <strong className={tones.down}>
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
