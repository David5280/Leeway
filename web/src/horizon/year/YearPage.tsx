// A year of the owner's money: how much of it they kept, a drawing of where
// every dollar went, the months that helped and hurt the most, and what years
// like it would come to. Another year is one press away.

import { useState, type ReactNode } from 'react'
import { savedBand } from '../../../../server/src/domain/retirement/projection'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { Shell } from '../../components/Shell'
import { useApp } from '../../lib/app'
import { isoDaysAgo } from '../../lib/dates'
import { monthYear } from '../../lib/format'
import { paths } from '../../routes'
import { About } from '../About'
import { Back } from '../Back'
import '../horizon.css'
import type { Horizon } from '../outcome'
import { Problem } from '../Page'
import { Answer } from '../PageAnswer'
import { Figure, Standing } from '../Standing'
import { BigThings } from './BigThings'
import { River } from './River'
import { WhatCovered } from './WhatCovered'
import './year.css'
import { bestAndWorst, yearOf, yearsKnown, yearToOpen, type YearMoney } from './year'

/** Enough for this year and the one before it. */
const MONTHS = 24

export function YearPage() {
  const { settings } = useApp()
  const totals = useAction('get_monthly_totals', { months: MONTHS })
  const categories = useAction('list_categories')
  const { data: horizon } = useAction('get_horizon')
  const [picked, setPicked] = useState<number | null>(null)
  const error = totals.error ?? categories.error
  const years = totals.data ? yearsKnown(totals.data) : []
  const year = picked ?? yearToOpen(years, isoDaysAgo(0, settings.timeZone))
  const money =
    totals.data && categories.data && year !== null
      ? yearOf(totals.data, categories.data, year)
      : null
  return (
    <Shell>
      <div className="hz">
        <Back to={paths.spending()} label="Spending" />
        {money && (
          <TheYear money={money} horizon={horizon}>
            <Years years={years} shown={money.year} onPick={setPicked} />
          </TheYear>
        )}
        {totals.data && categories.data && !money && (
          <Answer title="No year to show yet">
            It starts with your first whole month of transactions.
          </Answer>
        )}
        {error && !money && (
          <Problem>Leeway couldn’t read your year just now. {error.message}</Problem>
        )}
      </div>
    </Shell>
  )
}

function TheYear({
  money,
  horizon,
  children,
}: {
  money: YearMoney
  horizon: Horizon | undefined
  /** The years to pick from. */
  children: ReactNode
}) {
  const { inCents, outCents, keptCents } = money
  return (
    <div className="hz-view">
      <div className="hz-lead">
        <YearHeadline money={money} />
        {children}
      </div>
      <Standing title={String(money.year)} note={<MonthsNote money={money} />}>
        <Figure name="Came in" cents={inCents} />
        <Figure name="Went out" cents={outCents} tone="hz-tone-owe" />
        <Figure
          name={keptCents < 0 ? 'Short' : 'Kept'}
          cents={Math.abs(keptCents)}
          tone={keptCents < 0 ? 'hz-tone-owe' : 'hz-tone-save'}
        />
      </Standing>
      <section className="hz-wide" aria-labelledby="river">
        <h2 id="river">Where every dollar went</h2>
        <p className="hz-hint">
          Each is as thick as its money. Press one to look closer.
          {keptCents < 0 && ` The red end is what ${money.year} did not bring in.`}
        </p>
        <River money={money} />
      </section>
      {keptCents < 0 && <WhatCovered money={money} />}
      <BigThings year={money.year} />
      {keptCents > 0 && horizon?.later && <YearsLikeIt money={money} later={horizon.later} />}
    </div>
  )
}

function YearHeadline({ money: { year, months, inCents, keptCents } }: { money: YearMoney }) {
  const { settings } = useApp()
  const short = keptCents < 0
  const first = months[0]!
  const partial = first.start.slice(5, 7) !== '01'
  return (
    <Answer
      title={
        <>
          {short ? `${year} cost ` : 'You kept '}
          <span className={short ? 'hz-tone-owe' : 'hz-tone-save'}>
            <Money cents={Math.abs(keptCents)} />
          </span>
          {short ? ' more than it brought in' : ` of what ${year} brought in`}
        </>
      }
    >
      {inCents > 0 &&
        (short
          ? `For every $100 that came in, $${outOf100(inCents - keptCents, inCents)} went out. `
          : `That is $${outOf100(keptCents, inCents)} of every $100. `)}
      {partial &&
        `It counts from ${monthYear(first.start, settings.locale)}, your first whole month. `}
      {months.at(-1)!.current && 'This month is still running.'}
    </Answer>
  )
}

const outOf100 = (cents: number, ofCents: number): number => Math.round((cents / ofCents) * 100)

/** The month that kept the most, and the one that kept the least. */
function MonthsNote({ money: { months } }: { money: YearMoney }) {
  const { settings } = useApp()
  const found = bestAndWorst(months)
  if (!found) return null
  const { best, worst } = found
  const name = (start: string) => monthYear(start, settings.locale).split(' ')[0]
  return (
    <>
      {name(best.start)} was the best month, {best.keptCents < 0 ? 'only ' : 'with '}
      <Money cents={Math.abs(best.keptCents)} /> {best.keptCents < 0 ? 'short' : 'left'}.{' '}
      {name(worst.start)} was the hardest, with <Money cents={Math.abs(worst.keptCents)} />{' '}
      {worst.keptCents < 0 ? 'more out than in' : 'left'}.
    </>
  )
}

/** What keeping as much every month until retirement would come to, invested. */
function YearsLikeIt({
  money: { keptCents, months },
  later,
}: {
  money: YearMoney
  later: NonNullable<Horizon['later']>
}) {
  const aMonthCents = Math.round(keptCents / months.length)
  const { low, high } = savedBand(aMonthCents, later.monthsToGo, later)
  if (later.monthsToGo === 0) return null
  return (
    <p className="hz-say hz-wide">
      Keep as much every month until you’re {later.atAge} and invest it, and it could add{' '}
      <strong>
        <About cents={low} /> to <About cents={high} />
      </strong>{' '}
      in today’s dollars. A range, not a promise.
    </p>
  )
}

function Years({
  years,
  shown,
  onPick,
}: {
  years: number[]
  shown: number
  onPick: (year: number) => void
}) {
  if (years.length < 2) return null
  return (
    <div className="hz-asks" role="group" aria-label="Year to show">
      {years.map((year) => (
        <button
          key={year}
          type="button"
          className="hz-chip"
          aria-pressed={year === shown}
          onClick={() => onPick(year)}
        >
          {year}
        </button>
      ))}
    </div>
  )
}
