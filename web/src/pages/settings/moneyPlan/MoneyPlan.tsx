// The Your money plan group: how each paycheck is shared out, which every
// number in Leeway follows (safe to spend, card dues, the check-in, the debt
// planner and Ask Leeway). Each card here is one choice; the card plans are
// compared with the owner's own figures on Paying off your cards.

import { Link } from 'react-router-dom'
import { useAction } from '../../../api/hooks'
import { Segmented, Setting, LoadingOrError } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { paths } from '../../../routes'
import { EssentialsLine } from '../../plan/goals/EmergencyFund'
import { GoalAmount } from '../../plan/goals/GoalAmount'
import { Section, useSave } from '../Section'
import { CushionControls } from './CushionControls'
import { PLAN_NAMES, PLAN_ORDER, planWords, type CardPlan } from '../../plan/cards/planText'

/** The plans as a switch: the figures that compare them are on Paying off your cards. */
const PLAN_OPTIONS = PLAN_ORDER.map((value) => ({ value, label: PLAN_NAMES[value] }))

export function CardPaymentsSection() {
  const save = useSave()
  const { settings, money } = useApp()
  const { cardPlan } = settings.savingsPlan
  return (
    <Section id="card-payments" title="Card payments">
      <Setting
        label="How to pay your cards"
        hint={planWords(cardPlan, settings.savingsPlan, money).about}
      >
        <Segmented
          label="How to pay your cards"
          value={cardPlan}
          options={PLAN_OPTIONS}
          onChange={(pick: CardPlan) => save.settings({ savingsPlan: { cardPlan: pick } })}
        />
      </Setting>
      <Link to={paths.cardPayoff()} className="btn">
        Compare the plans
      </Link>
    </Section>
  )
}

export function CushionSection() {
  return (
    <Section
      id="cushion"
      title="Starter safety fund"
      hint="While it fills, it takes its share of what is free. Once it is full, Split with savings sends every spare dollar to cards."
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
