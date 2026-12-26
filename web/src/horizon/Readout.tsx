// How things stand at the moment the owner is looking at: a day, a month or a
// year along the picture, in three figures and one line.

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
import { Figure, Standing } from './Standing'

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

function Day({ horizon, outcome, stretches, day }: Omit<Props, 'moment'> & { day: number }) {
  const { settings } = useApp()
  const standing = dayStanding(horizon, outcome, stretches, day)
  const date = dayLabel(standing.date, settings.locale)
  // Before anything is sent today, the figures are what the bank shows.
  const now = day === 0
  return (
    <Standing
      title={now ? `Today, ${date}` : date}
      note={
        now ? (
          <TodayNote horizon={horizon} outcome={outcome} stretches={stretches} />
        ) : (
          <DayNote standing={standing} />
        )
      }
    >
      <Figure name="In checking" cents={now ? horizon.now.cashCents : standing.heldCents} />
      <Figure name="Owed" cents={now ? outcome.owedCents : standing.owedCents} tone="hz-tone-owe" />
      <Figure
        name="For fun"
        cents={now ? outcome.share.funCents : standing.funCents}
        tone="hz-tone-fun"
      />
    </Standing>
  )
}

/** What to know today about the paychecks ahead. */
function TodayNote({ horizon, outcome, stretches }: Omit<Props, 'moment'>) {
  const { settings } = useApp()
  const short = firstShort(stretches)
  // The headline already says so of the card it pays.
  const paid = horizon.now.moves[0]?.accountId
  const finish = outcome.finishes.find((one) => one.accountId !== paid)
  if (!short && finish) {
    return (
      <>
        {finish.name} can wait for your {shortDate(finish.payday, settings.locale)} paycheck. Paid
        by {shortDate(finish.dueDate, settings.locale)}, it costs no interest.
      </>
    )
  }
  const [kept] = outcome.kept
  if (!short && kept) return <KeptNote kept={kept} />
  if (!short) return 'Move along the picture to see any day or year.'
  return (
    <>
      The {shortDate(addDays(horizon.today, short.startDay), settings.locale)} paycheck runs{' '}
      <Money cents={-short.spareCents} /> short. Hold that much back before then.
    </>
  )
}

/** Which paycheck helps which, so a short one is no surprise. */
function KeptNote({ kept: { from, payday, cents } }: { kept: Outcome['kept'][number] }) {
  const { settings } = useApp()
  const on = (iso: string) => shortDate(iso, settings.locale)
  return (
    <>
      More is due from your {on(payday)} paycheck than it covers.{' '}
      {from ? `Your ${on(from)} paycheck keeps` : 'This one keeps'} <Money cents={cents} /> for it.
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
    <Standing
      title={monthYear(standing.date, settings.locale)}
      note={
        next ? `Working on: ${next}.` : 'Everything on your list is done. It is free to invest.'
      }
    >
      <Figure name="Left to pay off" cents={standing.owedCents} tone="hz-tone-owe" />
      <Figure name="Saved for goals" cents={standing.savedCents} tone="hz-tone-save" />
      <Figure name="Free each month" cents={standing.monthlyCents} />
    </Standing>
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
    <Standing
      title={`${year}, age ${age}`}
      note="Only the new money, in today’s dollars. What you have already grows beside it."
    >
      <Figure name="Low" cents={point.low} />
      <Figure name="Middle" cents={point.mid} tone="hz-tone-save" />
      <Figure name="High" cents={point.high} />
    </Standing>
  )
}
