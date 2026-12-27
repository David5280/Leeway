// "Is your date getting closer?": the debt free date Leeway expected each
// week beside the one it expects now, at the owner's usual pace and on their
// plan, with what moved it. Not there until a forecast is a week old.

import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { plural } from '../../../../server/src/lib/words'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { monthYear, shortDate } from '../../lib/format'
import { Legend } from '../Legend'
import { lookBack, movedBy, pathOf, type ForecastDay, type Pace } from '../lookBack'
import type { Horizon } from '../outcome'
import { DatePath } from './DatePath'

const LEGEND = [
  ['owe', 'At your usual pace'],
  ['save', 'On your plan'],
] as const

export function DateMoves({ horizon }: { horizon: Horizon }) {
  const weeks = useAction('get_forecast_history').data
  const was = weeks && lookBack(weeks, horizon.today)
  if (!was) return null
  const path = pathOf(weeks, horizon)
  const now = path.at(-1)!
  // The usual pace is the honest one, so it answers whenever it was known both times.
  const pace: Pace =
    was.usualMonthlyCents !== null && now.usualMonthlyCents !== null ? 'usual' : 'plan'
  return (
    <section className="hz-wide hz-lately" aria-labelledby="date-moves">
      <div>
        <h2 id="date-moves">Is your date getting closer?</h2>
        <Answer was={was} now={now} pace={pace} />
        <Why was={was} now={now} pace={pace} />
      </div>
      <div>
        <Legend entries={LEGEND} />
        <DatePath path={path} />
        <p className="hz-hint">One dot a week, lower is sooner. A week with no dot had no date.</p>
      </div>
    </section>
  )
}

interface Between {
  was: ForecastDay
  now: ForecastDay
  pace: Pace
}

function Answer({ was, now, pace }: Between) {
  const { locale } = useApp().settings
  const [before, after] = [was[pace]?.[CARDS] ?? null, now[pace]?.[CARDS] ?? null]
  const { words, tone } = verdictOf(movedBy(was, now, pace, CARDS), before, after)
  return (
    <>
      <p className="hz-lately-said">
        <strong className={tone}>{words}</strong>
      </p>
      <p>
        On {shortDate(was.day, locale)}, {pace === 'usual' ? 'your usual pace' : 'your plan'} had{' '}
        {before ? `your debt gone in ${monthYear(before, locale)}` : 'no date in sight'}. Now{' '}
        {after ? `it is ${monthYear(after, locale)}` : 'there is none'}.
      </p>
    </>
  )
}

/** Whether the date moved, in a few words. */
function verdictOf(later: number | null, before: string | null, after: string | null) {
  if (later === 0 || (!before && !after)) return { words: 'About the same' }
  if (later === null) {
    return after
      ? { words: 'Yes, there is a date now', tone: 'hz-tone-save' }
      : { words: 'No, there is no date now', tone: 'hz-tone-owe' }
  }
  return later < 0
    ? { words: `Yes, ${plural(-later, 'month')} sooner`, tone: 'hz-tone-save' }
    : { words: `No, ${plural(later, 'month')} later`, tone: 'hz-tone-owe' }
}

/** What the date rests on, then and now: what is owed, and what a month has for it. */
function Why({ was, now, pace }: Between) {
  const owedCents = now.owedCents - was.owedCents
  const monthCents =
    pace === 'usual'
      ? now.usualMonthlyCents! - was.usualMonthlyCents!
      : now.planMonthlyCents - was.planMonthlyCents
  return (
    <ul className="hz-side hz-lately-next">
      <li>
        <span>You owe</span>
        <Change cents={owedCents} good={owedCents < 0} />
      </li>
      <li>
        <span>{pace === 'usual' ? 'A usual month leaves' : 'Your budgets leave a month'}</span>
        <Change cents={monthCents} good={monthCents > 0} />
      </li>
    </ul>
  )
}

/** "$900 less", green when it brings the date closer. */
function Change({ cents, good }: { cents: number; good: boolean }) {
  if (Math.abs(cents) < 100) return <strong>the same</strong>
  return (
    <strong className={good ? 'hz-tone-save' : 'hz-tone-owe'}>
      <Money cents={Math.abs(cents)} /> {cents < 0 ? 'less' : 'more'}
    </strong>
  )
}
