// The Your money plan group: how each paycheck is shared out, which every
// number in Leeway follows (safe to spend, card dues, the check-in, the debt
// planner and Ask Leeway). Each card here is one choice, with what it does
// to the owner's own money shown beside it.

import { useAction } from '../../../api/hooks'
import { Segmented, Setting, LoadingOrError } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { EssentialsLine } from '../../plan/goals/EmergencyFund'
import { GoalAmount } from '../../plan/goals/GoalAmount'
import { Section, useSave } from '../Section'
import { CushionControls } from './CushionControls'
import { CardList, PlanStrip, PlanTiles } from './PlanTiles'
import { PAYOFF_ORDERS, PLAN_ORDER, PLAN_WORDS, type CardPlan, type PayoffOrder } from './planText'

/** The plans as a plain switch, for when there are no figures yet to set beside them. */
const PLAN_OPTIONS = PLAN_ORDER.map((value) => ({ value, label: PLAN_WORDS[value].label }))

/** The three card plans, compared with the owner's own cards and pay. */
function CardPlans({ chosen, onPick }: { chosen: CardPlan; onPick: (plan: CardPlan) => void }) {
  const plan = useAction('get_money_plan')
  if (plan.data === undefined) return <LoadingOrError error={plan.error} />
  if (plan.data === null) {
    return (
      <div className="stack-sm">
        <Segmented
          label="How to pay your cards"
          value={chosen}
          options={PLAN_OPTIONS}
          onChange={onPick}
        />
        <span className="small muted">
          Once Leeway knows your pay schedule, it compares the plans with your own cards here.
        </span>
      </div>
    )
  }
  const option = plan.data.options.find((one) => one.cardPlan === chosen)!
  return (
    <>
      <PlanStrip option={option} />
      <PlanTiles plan={plan.data} chosen={chosen} onPick={onPick} />
      <CardList option={option} />
      <span className="small muted">
        Dates assume your pay, bills and budgets stay as they are, and that new card charges are
        paid off each month.
      </span>
    </>
  )
}

export function CardPaymentsSection() {
  const save = useSave()
  const { cardPlan, payoffOrder } = useApp().settings.savingsPlan
  const order = PAYOFF_ORDERS.find((one) => one.value === payoffOrder)!
  return (
    <Section id="card-payments" title="Card payments">
      <CardPlans
        chosen={cardPlan}
        onPick={(pick) => save.settings({ savingsPlan: { cardPlan: pick } })}
      />
      <Setting label="Extra goes first to" hint={order.about}>
        <Segmented
          label="Extra goes first to"
          value={payoffOrder}
          options={PAYOFF_ORDERS}
          onChange={(pick: PayoffOrder) => save.settings({ savingsPlan: { payoffOrder: pick } })}
        />
      </Setting>
    </Section>
  )
}

export function CushionSection() {
  return (
    <Section
      id="cushion"
      title="Starter cushion"
      hint="While it fills, it takes its share of what is free. Once it is full, Fastest sends every spare dollar to cards."
    >
      <CushionControls />
    </Section>
  )
}

export function GoalsSection() {
  const order = useAction('get_goal_order')
  const emergency = useAction('get_emergency_fund')
  return (
    <Section id="goals" title="Goals and essentials">
      {order.data ? <GoalAmount order={order.data} /> : <LoadingOrError error={order.error} />}
      {emergency.data && (
        <div>
          <span className="small">Your essentials size your emergency fund.</span>
          <EssentialsLine view={emergency.data} />
        </div>
      )}
    </Section>
  )
}

const PACE: { value: string; label: string }[] = [
  { value: '20', label: 'Relaxed' },
  { value: '10', label: 'Normal' },
  { value: '5', label: 'Strict' },
]

const WARN_AT = [50, 60, 70, 75, 80, 85, 90, 95, 100]

export function BudgetPaceSection() {
  const { settings } = useApp()
  const save = useSave()
  // An agent or an import can set any number, so a value that is not a preset
  // is offered as its own choice rather than shown as the wrong one.
  const pace = String(settings.paceTolerancePercent)
  const paceOptions = PACE.some((p) => p.value === pace)
    ? PACE
    : [...PACE, { value: pace, label: `Custom (${pace}%)` }]
  const warnAt = settings.defaultWarnAtPercent
  const warnAtOptions = WARN_AT.includes(warnAt)
    ? WARN_AT
    : [...WARN_AT, warnAt].sort((a, b) => a - b)
  return (
    <Section id="budget-pace" title="Budget pace">
      <Setting label="Warn at" hint="Each category can override this">
        <select
          className="input"
          aria-label="Warn at"
          value={warnAt}
          onChange={(e) => save.settings({ defaultWarnAtPercent: Number(e.target.value) })}
        >
          {warnAtOptions.map((p) => (
            <option key={p} value={p}>
              {p}% of a budget
            </option>
          ))}
        </select>
      </Setting>
      <Setting
        label="Pace sensitivity"
        hint={`How far ahead of steady spending counts as ahead: ${pace}% of the budget`}
      >
        <Segmented
          label="Pace sensitivity"
          value={pace}
          options={paceOptions}
          onChange={(value) => save.settings({ paceTolerancePercent: Number(value) })}
        />
      </Setting>
    </Section>
  )
}
