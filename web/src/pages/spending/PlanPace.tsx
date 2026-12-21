// Spending against the paycheck plan, day by day, under where the budgets
// land: every dollar the plan counts as spending money, so today's gap is the
// very figure Home and the plan give, a steady line to what the plan leaves,
// and anything past it in red. The sentence over it says the day it ran past.

import type { Output } from '../../api/client'
import { steadyAt } from '../../components/charts/pace'
import { PaceChart } from '../../components/charts/PaceChart'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { dayLabel } from '../../lib/format'

export type PlanSpending = NonNullable<Output<'get_plan_spending'>>

/** What was spent of the plan so far. */
const spentOf = (plan: PlanSpending) => plan.cumulative.at(-1)?.cents ?? 0

/**
 * The day spending ran past the plan for good: the first of the days it has
 * been past it since. Null while there is some of the plan left.
 */
export function passedOn(plan: PlanSpending): string | null {
  const lastWithin = plan.cumulative.findLastIndex((day) => day.cents <= plan.plannedCents)
  return plan.cumulative[lastWithin + 1]?.date ?? null
}

export function PlanPace({ plan }: { plan: PlanSpending }) {
  return (
    <div className="stack-sm">
      <strong>Your paycheck plan, day by day</strong>
      <PlanSentence plan={plan} />
      <PaceChart
        pace={{ ...plan, budgetCents: plan.plannedCents, projectedCents: null }}
        isCurrent
        name="Spending against your paycheck plan"
        limitName="Plan"
      />
    </div>
  )
}

/** Where spending stands: the day it passed the plan, or how it compares with a steady pace. */
function PlanSentence({ plan }: { plan: PlanSpending }) {
  const { settings } = useApp()
  const spentCents = spentOf(plan)
  const passed = passedOn(plan)
  if (passed) {
    return (
      <p className="small">
        You went past your plan's <Money cents={plan.plannedCents} /> on{' '}
        {dayLabel(passed, settings.locale)}. You're{' '}
        <span className="over strong">
          <Money cents={spentCents - plan.plannedCents} /> over
        </span>
        .
      </p>
    )
  }
  const steadyCents = steadyAt(plan.plannedCents, plan.cumulative.length - 1, plan.days)
  const gap = spentCents - steadyCents
  return (
    <p className="small">
      <Money cents={spentCents} /> spent of your plan's <Money cents={plan.plannedCents} />,{' '}
      <span className={gap > 0 ? 'warn strong' : 'good strong'}>
        <Money cents={Math.abs(gap)} /> {gap > 0 ? 'more' : 'less'} than a steady pace
      </span>
      .
    </p>
  )
}
