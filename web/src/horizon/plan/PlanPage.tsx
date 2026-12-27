// Plan in the new look: where every dollar of this paycheck goes, how far
// each has got, and where that leads: when the cards are paid off, and each
// goal. Under the picture is everything it is drawn from: whether something
// new fits, the pay, the yearly costs and the goals. What the owner chooses
// here is kept, always by a press of its own.

import { useState } from 'react'
import { useAction } from '../../api/hooks'
import type { Playbook } from '../../api/client'
import { usePaydayPlaybook } from '../../api/playbook'
import { Shell } from '../../components/Shell'
import type { MoneyPlan } from '../../pages/plan/cards/planText'
import { AffordCheck } from '../../pages/plan/goals/afford/AffordCheck'
import { useGoalEditing } from '../../pages/plan/goals/GoalEditor'
import { GoalsSection } from '../../pages/plan/goals/GoalsSection'
import { YearlyCosts } from '../../pages/plan/goals/yearly/YearlyCosts'
import { PayCard } from '../../pages/plan/payday/PayCard'
import { PaystubCard } from '../../pages/plan/payday/PaystubCard'
import { hasCloseOut } from '../../pages/plan/payday/playbookText'
import { Cards } from '../Cards'
import { PLAN_SECTIONS } from '../../pages/plan/sections'
import '../horizon.css'
import type { Horizon } from '../outcome'
import { Problem } from '../Page'
import { DebtPlans } from './DebtPlans'
import { ExtraMoney } from './ExtraMoney'
import { Goals } from './Goals'
import { LastPaycheck } from './LastPaycheck'
import { NoPay } from './NoPay'
import { flowLines, PaycheckFlow } from './PaycheckFlow'
import { PaycheckReadout } from './PaycheckReadout'
import { PaycheckYear } from './PaycheckYear'
import './plan.css'
import { NoPlan, PlanHeadline } from './PlanHeadline'
import { Raise } from './Raise'
import { UsualMonth } from './UsualMonth'

export function PlanPage() {
  const { data: playbook, error } = usePaydayPlaybook()
  const { data: moneyPlan } = useAction('get_money_plan')
  const { data: horizon } = useAction('get_horizon')
  const goals = useGoalEditing()
  return (
    <Shell sections={PLAN_SECTIONS}>
      <div className="hz">
        {playbook && (
          <Plan
            playbook={playbook}
            moneyPlan={moneyPlan}
            horizon={horizon}
            onAddGoal={() => goals.open({ goal: null, kind: 'purchase' })}
          />
        )}
        {error && !playbook && (
          <Problem>Leeway couldn’t read your plan just now. {error.message}</Problem>
        )}
      </div>
      {(playbook || error) && (
        <Cards title="What it is built from">
          <AffordCheck onSaveFor={(draft) => goals.open({ goal: null, kind: 'purchase', draft })} />
          <PayCard />
          <PaystubCard />
          <YearlyCosts />
          <GoalsSection
            editing={goals.editing}
            orderAbove
            onOpen={goals.open}
            onClose={goals.close}
          />
        </Cards>
      )}
    </Shell>
  )
}

function Plan({
  playbook,
  moneyPlan,
  horizon,
  onAddGoal,
}: {
  playbook: Playbook
  /** Undefined until read, null with too little to compare the card plans from. */
  moneyPlan: MoneyPlan | null | undefined
  horizon: Horizon | undefined
  /** Opens the form for a new goal, among the cards below. */
  onAddGoal: () => void
}) {
  const [picked, setPicked] = useState<number | null>(null)
  const { split, closeOut } = playbook
  if (!split) return <NoPlan />
  const line = picked === null ? null : (flowLines(split)[picked] ?? null)
  // Cards that owe nothing need no plan.
  const owes = moneyPlan?.options.some((option) => option.outlook.months !== 0)
  return (
    <>
      <div className="hz-view">
        <div className="hz-lead">
          <PlanHeadline split={split} />
        </div>
        <PaycheckReadout split={split} line={line} />
        <div className="hz-picture hz-plan-picture">
          <section className="hz-part" aria-labelledby="flow">
            <h2 id="flow">Every dollar’s job</h2>
            <p className="hz-hint">Solid is done. Press one to see why it gets that much.</p>
            <PaycheckFlow split={split} picked={picked} onPick={setPicked} />
          </section>
          {moneyPlan && owes && <DebtPlans plan={moneyPlan} />}
        </div>
      </div>
      {horizon?.ahead?.usual && (
        <UsualMonth today={horizon.today} month={horizon.ahead.usual} ahead={horizon.ahead} />
      )}
      <PaycheckYear />
      {horizon?.ahead && <WhatIf horizon={horizon} ahead={horizon.ahead} />}
      <div className="hz-low">
        {horizon?.ahead && <Goals horizon={horizon} onAdd={onAddGoal} />}
        {hasCloseOut(closeOut) && <LastPaycheck closeOut={closeOut} />}
      </div>
    </>
  )
}

/** Good luck and bad: more money than the plan counts on, once or every month, and none coming in. */
function WhatIf({ horizon, ahead }: { horizon: Horizon; ahead: NonNullable<Horizon['ahead']> }) {
  const plan = { today: horizon.today, ahead }
  return (
    <>
      <ExtraMoney {...plan} />
      <Raise horizon={horizon} />
      <NoPay {...plan} />
    </>
  )
}
