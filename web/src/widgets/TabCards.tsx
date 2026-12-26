// Home's four tab cards, one line from each tab in the map's order: cash to
// payday (Plan), spending pace (Spending), your top goal (Plan) and net
// worth (Wealth). Each repeats its tab's figure on purpose and opens that tab,
// where the figure is explained and acted on, and draws it small at its foot
// (TabVisuals.tsx). What you can spend is Leeway's alone, so none of these
// says money left.

import type { CashFlow, Goal } from '../api/client'
import { useAction } from '../api/hooks'
import { Money } from '../components/design/Money'
import { StatusPill } from '../components/design/StatusPill'
import { WorthChangeLine } from '../components/WorthChange'
import { useApp } from '../lib/app'
import { dayLabel, periodWord } from '../lib/format'
import { shortPlan } from '../lib/goalText'
import { LIMIT_WORDS, type SpendingLimit } from '../lib/spendingLimit'
import { worthChange } from '../lib/worth'
import { paths } from '../routes'
import { TabCard, TabCardWaiting } from './TabCard'
import { CashCover, GoalBar, PaceBar, WorthSpark } from './TabVisuals'

/** Plan's payday card: what the bills before payday come to, and whether the cash covers them. */
export function CashToPaydayCard() {
  const cash = useAction('get_cash_flow')
  const name = 'Bills before payday'
  if (!cash.data) return <TabCardWaiting name={name} error={cash.error} />
  return (
    <TabCard
      name={name}
      to={paths.plan()}
      figure={<Money cents={cash.data.billsDueCents} precision="cents" />}
      visual={<CashCover flow={cash.data} />}
    >
      <CashStatus flow={cash.data} />
    </TabCard>
  )
}

/** Whether the cash in checking covers the bills before payday, and when payday is. */
function CashStatus({ flow }: { flow: CashFlow }) {
  const { settings } = useApp()
  const payday = `payday ${dayLabel(flow.nextPayday, settings.locale)}`
  // No checking balance yet: unknown, never "covered" and never short.
  if (!flow.cashKnown) return <span className="muted">Due before {payday}</span>
  if (flow.shortfallCents > 0) {
    // Red only before a known payday, as the server's spendable decides; an
    // estimated payday may move, so the shortfall is one to watch.
    const status = flow.paydayEstimate ? 'watch' : 'over'
    return (
      <>
        <StatusPill status={status} label="Short" />
        <span className="muted">
          by <Money cents={flow.shortfallCents} /> before {payday}
        </span>
      </>
    )
  }
  if (flow.billsDueCents === 0) return <span className="muted">None due before {payday}</span>
  return (
    <>
      <StatusPill status="ok" label="Covered" />
      <span className="muted">until {payday}</span>
    </>
  )
}

/** Within this many points of the limit, where spending lands reads as on pace. */
const ON_PACE_POINTS = 2

/** Spending's card: how much of the spending limit is used, and whether that is on pace. */
export function SpendingPaceCard() {
  const limit = useAction('get_spending_limit')
  const name = 'Spending pace'
  if (limit.data === undefined) return <TabCardWaiting name={name} error={limit.error} />
  // With neither a plan nor a budget there is nothing to measure yet.
  if (limit.data === null || limit.data.limitCents <= 0) {
    return (
      <TabCard name={name} to={paths.spending()} figure="Not set up">
        <span className="muted">Give a category a budget to follow it</span>
      </TabCard>
    )
  }
  const used = limitUsed(limit.data)
  const state = limitState(limit.data)
  const { status } = PACE_WORDS[state]
  const label = state === 'over' ? LIMIT_WORDS[limit.data.by].past : PACE_WORDS[state].label
  return (
    <TabCard
      name={name}
      to={paths.spending()}
      figure={`${used}% used`}
      visual={<PaceBar limit={limit.data} used={used} status={status} />}
    >
      <StatusPill status={status} label={label} />
      <span className="muted">
        of <Money cents={limit.data.limitCents} />
      </span>
    </TabCard>
  )
}

/** The share of the limit spent so far, in whole percent. */
export function limitUsed({ spentCents, limitCents }: SpendingLimit): number {
  return Math.round((spentCents / limitCents) * 100)
}

type PaceState = 'on' | 'ahead' | 'over'

/** Each state's pill: its color, and the words that say it. */
const PACE_WORDS = {
  on: { status: 'ok', label: 'On pace' },
  ahead: { status: 'watch', label: 'Ahead of pace' },
  over: { status: 'over', label: '' },
} as const satisfies Record<PaceState, { status: 'ok' | 'watch' | 'over'; label: string }>

/** Already past the limit, heading past it by the end, or on pace. */
export function limitState({ leftCents, projectedCents, limitCents }: SpendingLimit): PaceState {
  if (leftCents < 0) return 'over'
  // Landing within a couple of points of the limit is on pace, not ahead.
  const past = projectedCents - limitCents
  return past > (limitCents * ON_PACE_POINTS) / 100 ? 'ahead' : 'on'
}

/**
 * The goal at the top of the goal order that is still being saved for, or
 * the first goal when every one is done.
 */
export function topGoal(goals: Goal[]): Goal | undefined {
  const saving = (goal: Goal) => goal.status === 'in_progress' || goal.status === 'past_due'
  return goals.find(saving) ?? goals[0]
}

/** Plan's goal card: the top goal, how far along it is, and whether it is on track. */
export function TopGoalCard() {
  const { money, settings } = useApp()
  const goals = useAction('list_goals')
  const name = 'Your top goal'
  if (!goals.data) return <TabCardWaiting name={name} error={goals.error} />
  const goal = topGoal(goals.data)
  if (!goal) {
    return (
      <TabCard name={name} to={paths.plan()} figure="No goals yet">
        <span className="muted">Start one on Plan</span>
      </TabCard>
    )
  }
  const plan = shortPlan(goal, money, periodWord(settings.period.kind))
  return (
    <TabCard
      name={name}
      to={paths.plan()}
      figure={`${goal.percent}%`}
      visual={<GoalBar goal={goal} />}
    >
      <span className="ellipsis">{goal.name}</span>
      <span className={plan.tone || 'muted'}>{plan.text}</span>
    </TabCard>
  )
}

/** Wealth's card: net worth, and how far it moved over the last year. */
export function NetWorthCard() {
  const worth = useAction('get_net_worth', { days: 365 })
  const name = 'Net worth'
  if (!worth.data) return <TabCardWaiting name={name} error={worth.error} />
  const change = worthChange(worth.data)
  return (
    <TabCard
      name={name}
      to={paths.wealth()}
      figure={
        <Money
          cents={worth.data.netWorthCents}
          tone={worth.data.netWorthCents < 0 ? 'problem' : undefined}
        />
      }
      visual={<WorthSpark worth={worth.data} />}
    >
      {change && <WorthChangeLine change={change} />}
    </TabCard>
  )
}
