// The Plan tab's first page, Your plan: where does this paycheck go, and am
// I on track for what I'm saving for? In the order a paycheck flows: this
// paycheck's split leads (or, on payday, how the last period closed), then
// the pay that starts it all, found or entered, with a tap to confirm or
// change it (and the way to add it while none is known), what the newest
// paystub shows, and what each paycheck of the year ahead leaves. Then the
// goals that paycheck feeds: what is set aside and the goal next to land,
// "Can I afford it?", the yearly costs saved toward, then the emergency fund
// and every goal in the order it is funded. Bills, with cash until payday,
// live under Spending, and the next few paychecks bill by bill on Home
// (Paycheck by paycheck). Paying off the cards is Plan's other section
// (plan/sections.ts). A "Save for it" from the afford check opens a purchase
// goal filled in from what was typed.

import { Shell } from '../components/Shell'
import { AffordCheck } from './plan/goals/afford/AffordCheck'
import { useGoalEditing } from './plan/goals/GoalEditor'
import { GoalsSection } from './plan/goals/GoalsSection'
import { GoalsLead } from './plan/goals/lead/GoalsLead'
import { YearlyCosts } from './plan/goals/yearly/YearlyCosts'
import { PayCard } from './plan/payday/PayCard'
import { PaycheckYearCard } from './plan/payday/PaycheckYearCard'
import { PaystubCard } from './plan/payday/PaystubCard'
import { Playbook } from './plan/payday/Playbook'
import { PLAN_SECTIONS } from './plan/sections'

export function Plan() {
  const { editing, open, close } = useGoalEditing()
  return (
    <Shell columns sections={PLAN_SECTIONS}>
      <h1>Your plan</h1>
      <Playbook />
      <PayCard />
      <PaystubCard />
      <PaycheckYearCard />
      <GoalsLead />
      <AffordCheck onSaveFor={(draft) => open({ goal: null, kind: 'purchase', draft })} />
      <YearlyCosts />
      {/* Last, as every goal runs across the page under the columns on a wide screen. */}
      <GoalsSection editing={editing} onOpen={open} onClose={close} />
    </Shell>
  )
}
