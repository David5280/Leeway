// What is due on the day looked at along the line, and by then in all.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { dayLabel, shortDate } from '../../lib/format'
import { Figure, Standing } from '../Standing'
import { standingOn, type BillsDay, type Due, type Weeks } from './weeks'

const MONTHS = 12

export function BillsReadout({
  weeks,
  day,
  monthlyCents,
}: {
  weeks: Weeks
  day: number
  /** What every tracked bill comes to in a month; undefined until it is read. */
  monthlyCents: number | undefined
}) {
  const { settings } = useApp()
  const standing = standingOn(weeks, day)
  const date = dayLabel(standing.date, settings.locale)
  if (day === 0) {
    return (
      <Standing title={`Today, ${date}`} note={<DayNote standing={standing} />}>
        <Figure name="Due today" cents={standing.dayCents} tone="hz-tone-owe" />
        {monthlyCents !== undefined && (
          <>
            <Figure name="Bills a month" cents={monthlyCents} />
            <Figure name="Bills a year" cents={monthlyCents * MONTHS} />
          </>
        )}
      </Standing>
    )
  }
  return (
    <Standing title={date} note={<DayNote standing={standing} />}>
      <Figure name="That day" cents={standing.dayCents} tone="hz-tone-owe" />
      <Figure name="By then" cents={standing.soFarCents} />
    </Standing>
  )
}

/** Everything on the day by name, or the next thing due when it has nothing. */
function DayNote({ standing: { due, next } }: { standing: BillsDay }) {
  const { settings } = useApp()
  if (due.length > 0) {
    return due.map((one, index) => (
      <span key={one.key}>
        {index > 0 && ' '}
        <DueWords due={one} />
      </span>
    ))
  }
  if (!next) return 'Nothing more is due in the weeks shown.'
  return (
    <>
      Nothing is due. Next is {next.name}, <Money cents={next.cents!} precision="cents" /> on{' '}
      {shortDate(next.date, settings.locale)}.
    </>
  )
}

/** One thing due, as a sentence. */
function DueWords({ due: { name, kind, cents, cardName, overdue } }: { due: Due }) {
  if (kind === 'event') {
    return (
      <>
        {name}
        {cents ? (
          <>
            : put <Money cents={cents} /> aside.
          </>
        ) : (
          '.'
        )}
      </>
    )
  }
  const amount = <Money cents={cents!} precision="cents" />
  if (cardName) {
    return (
      <>
        {name}, {amount}, goes on {cardName}.
      </>
    )
  }
  return (
    <>
      {name}
      {overdue ? ' is overdue: ' : ' takes '}
      {amount}.
    </>
  )
}
