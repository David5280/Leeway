// The small picture at the foot of each Home tab card, so the row shows how
// things stand at a glance and not only a figure: how much of the cash in
// checking the bills before payday take, how far through the budget
// spending is against how far through the period it is, how close the top
// goal is, and which way net worth has gone over the year. The figures are
// in the card's words already, so the pictures are hidden from screen
// readers rather than read out twice inside the card's link.

import type { CashFlow, Goal, NetWorth, SpendingPace } from '../api/client'
import { Money } from '../components/design/Money'
import { Sparkline } from '../components/design/Sparkline'
import { Progress } from '../components/ui'

/** The share `part` is of `whole`, in percent; 0 when there is no whole. */
export function shareOf(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0
}

/**
 * The bar's color for the bills against the cash: red when they run past it
 * before a known payday, amber when that payday is only an estimate (the
 * same as the card's pill), the accent when the cash covers them.
 */
export function coverColor(flow: CashFlow): string {
  if (flow.shortfallCents <= 0) return 'var(--accent)'
  return flow.paydayEstimate ? 'var(--warn-fill)' : 'var(--over-fill)'
}

/**
 * The bills before payday against the cash in checking. A shortfall fills
 * the bar, as the cash (floored at zero) or an overdraft can leave too
 * little to measure against. Nothing while the cash is unknown, since an
 * empty bar would read as no cash at all.
 */
export function CashCover({ flow }: { flow: CashFlow }) {
  if (!flow.cashKnown) return null
  const percent = flow.shortfallCents > 0 ? 100 : shareOf(flow.billsDueCents, flow.cashCents)
  return (
    <>
      <Progress percent={percent} color={coverColor(flow)} decorative />
      <span className="small muted">
        of <Money cents={flow.cashCents} /> in checking
      </span>
    </>
  )
}

/** The pace bar's color for each status. */
const PACE_COLORS = {
  ok: 'var(--accent)',
  watch: 'var(--warn-fill)',
  over: 'var(--over-fill)',
}

/** How far through the period today is, in percent: the days counted so far over all its days. */
export function periodElapsed(pace: SpendingPace): number {
  return shareOf(Math.min(pace.cumulative.length, pace.days), pace.days)
}

/**
 * The budget used, with a tick at how far through the period today is: a
 * fill short of the tick is spending slower than the calendar. Its color is
 * the card's own status: amber heading over, red once over.
 */
export function PaceBar({
  pace,
  used,
  status,
}: {
  pace: SpendingPace
  used: number
  status: keyof typeof PACE_COLORS
}) {
  const day = Math.min(pace.cumulative.length, pace.days)
  return (
    <>
      <Progress
        percent={used}
        marker={periodElapsed(pace)}
        color={PACE_COLORS[status]}
        decorative
      />
      <span className="small muted">
        Day {day} of {pace.days}
      </span>
    </>
  )
}

/** The top goal's progress, in the goal's own color. */
export function GoalBar({ goal }: { goal: Goal }) {
  return <Progress percent={goal.percent} color={goal.color} decorative />
}

/** Net worth over the history read, for the shape of it; nothing under two days of it. */
export function WorthSpark({ worth }: { worth: NetWorth }) {
  return <Sparkline values={worth.history.map((point) => point.netWorthCents)} area />
}
