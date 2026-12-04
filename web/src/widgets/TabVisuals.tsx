// The small picture at the foot of each Home tab card, so the row shows how
// things stand at a glance and not only a figure: how much of the cash in
// checking the bills before payday take, how far through the budget
// spending is against how far through the period it is, how close the top
// goal is, and which way net worth has gone over the year.

import type { CashFlow, Goal, NetWorth, SpendingPace } from '../api/client'
import { Money } from '../components/design/Money'
import { Sparkline } from '../components/design/Sparkline'
import { Progress } from '../components/ui'
import { useApp } from '../lib/app'

/** The share `part` is of `whole`, in percent; 0 when there is no whole. */
export function shareOf(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0
}

/**
 * The bills before payday against the cash in checking. Red when they run
 * past it; nothing while the cash is unknown, since an empty bar would read
 * as no cash at all.
 */
export function CashCover({ flow }: { flow: CashFlow }) {
  const { money } = useApp()
  if (!flow.cashKnown) return null
  const short = flow.shortfallCents > 0
  const label = `Bills ${money(flow.billsDueCents)} of ${money(flow.cashCents)} in checking`
  return (
    <>
      <Progress
        percent={shareOf(flow.billsDueCents, flow.cashCents)}
        color={short ? 'var(--over-fill)' : 'var(--accent)'}
        aria-label={label}
      />
      <span className="small muted">
        of <Money cents={flow.cashCents} /> in checking
      </span>
    </>
  )
}

/** How far through the period today is, in percent: the days counted so far over all its days. */
export function periodElapsed(pace: SpendingPace): number {
  return shareOf(Math.min(pace.cumulative.length, pace.days), pace.days)
}

/**
 * The budget used, with a tick at how far through the period today is: a
 * fill short of the tick is spending slower than the calendar. Amber once
 * the projection runs over, the same as the card's status says.
 */
export function PaceBar({
  pace,
  used,
  ahead,
}: {
  pace: SpendingPace
  used: number
  ahead: boolean
}) {
  const day = Math.min(pace.cumulative.length, pace.days)
  return (
    <>
      <Progress
        percent={used}
        marker={periodElapsed(pace)}
        color={ahead ? 'var(--warn-fill)' : 'var(--accent)'}
        aria-label={`${used}% of the budget used, day ${day} of ${pace.days}`}
      />
      <span className="small muted">
        Day {day} of {pace.days}
      </span>
    </>
  )
}

/** The top goal's progress, in the goal's own color. */
export function GoalBar({ goal }: { goal: Goal }) {
  return (
    <Progress
      percent={goal.percent}
      color={goal.color}
      aria-label={`${goal.name}: ${goal.percent}% saved`}
    />
  )
}

/** Net worth across the year, for the shape of it; nothing under two days of history. */
export function WorthSpark({ worth }: { worth: NetWorth }) {
  const values = worth.history.map((point) => point.netWorthCents)
  return <Sparkline values={values} area label="Net worth over the last year" />
}
