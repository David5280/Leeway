// How things stand at the moment the owner is looking at: a day, a month or a
// year along the picture, in three figures and one line.

import type { ReactNode } from 'react'
import { payoffMonth } from '../../../server/src/domain/payoff'
import { Money } from '../components/design/Money'
import { useApp } from '../lib/app'
import { addDays } from '../lib/dates'
import { dayLabel, monthYear, shortDate } from '../lib/format'
import { dayStanding, firstShort, monthStanding, type DayStanding, type Moment } from './moment'
import type { Horizon, Outcome } from './outcome'
import { entryName } from './picture/goalMarks'
import { laterFan, pointAlong } from './picture/later'
import type { DrawnStretch } from './picture/layers'

interface Props {
  horizon: Horizon
  outcome: Outcome
  stretches: DrawnStretch[]
  moment: Moment
}

export function Readout({ moment, ...props }: Props) {
  if (moment.part === 'goals') return <Month {...props} month={moment.month} />
  if (moment.part === 'later') return <Year {...props} along={moment.along} />
  return <Day {...props} day={moment.day} />
}

/** One figure under its name; `tone` colors it by its job. */
function Figure({ name, cents, tone = '' }: { name: string; cents: number; tone?: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd className={tone}>
        <Money cents={cents} />
      </dd>
    </div>
  )
}

function Frame({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <section className="hz-readout" aria-live="polite" aria-label="Where things stand">
      <h2>{title}</h2>
      <dl>{children}</dl>
      <p>{note}</p>
    </section>
  )
}

function Day({ horizon, outcome, stretches, day }: Omit<Props, 'moment'> & { day: number }) {
  const { settings } = useApp()
  const standing = dayStanding(horizon, outcome, stretches, day)
  const date = dayLabel(standing.date, settings.locale)
  // Before anything is sent today, the figures are what the bank shows.
  const now = day === 0
  return (
    <Frame
      title={now ? `Today, ${date}` : date}
      note={
        now ? (
          <TodayNote horizon={horizon} stretches={stretches} />
        ) : (
          <DayNote standing={standing} />
        )
      }
    >
      <Figure name="In checking" cents={now ? horizon.now.cashCents : standing.heldCents} />
      <Figure
        name="On cards"
        cents={now ? outcome.owedCents : standing.owedCents}
        tone="hz-tone-owe"
      />
      <Figure
        name="For fun"
        cents={now ? outcome.share.funCents : standing.funCents}
        tone="hz-tone-fun"
      />
    </Frame>
  )
}

/** What to know today about the paychecks ahead. */
function TodayNote({ horizon, stretches }: Pick<Props, 'horizon' | 'stretches'>) {
  const { settings } = useApp()
  const short = firstShort(stretches)
  if (!short) return 'Move along the picture to see any day or year.'
  return (
    <>
      The {shortDate(addDays(horizon.today, short.startDay), settings.locale)} paycheck runs{' '}
      <Money cents={-short.spareCents} /> short. Hold that much back before then.
    </>
  )
}

function DayNote({ standing }: { standing: DayStanding }) {
  const [due] = standing.due
  if (due) {
    return (
      <>
        {due.name} takes <Money cents={due.cents} precision="cents" /> that day.
      </>
    )
  }
  if (standing.shortCents > 0) {
    return (
      <>
        This paycheck runs <Money cents={standing.shortCents} /> short of what it has to cover.
      </>
    )
  }
  if (standing.tightest) return 'Your tightest paycheck. Save bigger buys for the one after.'
  return 'Nothing is due that day.'
}

function Month({
  horizon,
  outcome,
  month,
}: Omit<Props, 'moment' | 'stretches'> & { month: number }) {
  const { settings } = useApp()
  if (!outcome.ahead) return null
  const standing = monthStanding(horizon, outcome, month)
  const next = standing.nextId && entryName(horizon, standing.nextId)
  return (
    <Frame
      title={monthYear(standing.date, settings.locale)}
      note={
        next ? `Working on: ${next}.` : 'Everything on your list is done. It is free to invest.'
      }
    >
      <Figure name="Left to pay off" cents={standing.owedCents} tone="hz-tone-owe" />
      <Figure name="Saved for goals" cents={standing.savedCents} tone="hz-tone-save" />
      <Figure name="Free each month" cents={standing.monthlyCents} />
    </Frame>
  )
}

function Year({
  horizon,
  outcome,
  along,
}: Omit<Props, 'moment' | 'stretches'> & { along: number }) {
  const facts = horizon.later
  const fan = facts && outcome.ahead && laterFan(facts, outcome.ahead.now)
  if (!facts || !fan) return null
  const point = pointAlong(fan, along)
  const year = payoffMonth(horizon.today, point.month)!.slice(0, 4)
  const age = facts.age + Number(year) - Number(horizon.today.slice(0, 4))
  return (
    <Frame
      title={`${year}, age ${age}`}
      note="Only the new money, in today’s dollars. What you have already grows beside it."
    >
      <Figure name="Low" cents={point.low} />
      <Figure name="Middle" cents={point.mid} tone="hz-tone-save" />
      <Figure name="High" cents={point.high} />
    </Frame>
  )
}
