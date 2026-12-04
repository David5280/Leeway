// The Plan tab: where does this paycheck go, and am I on track for what I'm
// saving for? It holds what the Payday and Goals tabs held, in the order a
// paycheck flows: this paycheck's split leads (or, on payday, how the last
// period closed), then cash until payday as a line, then the goals that
// paycheck feeds: what is set aside and the goal next to land, "Can I afford
// it?", the yearly costs saved toward and the pages a tap deeper, then the
// emergency fund and every goal in the order it is funded. Bills live under Spending, and the paychecks after this one on
// Home (Paycheck by paycheck). A "Save for it" from the afford check opens a
// purchase goal filled in from what was typed.

import { LinkRows, type LinkRow } from '../components/LinkRows'
import { Shell } from '../components/Shell'
import { paths } from '../routes'
import { CashFlowCard } from './plan/CashFlow'
import { AffordCheck } from './plan/goals/afford/AffordCheck'
import { useGoalEditing } from './plan/goals/GoalEditor'
import { GoalsSection } from './plan/goals/GoalsSection'
import { GoalsLead } from './plan/goals/lead/GoalsLead'
import { YearlyCosts } from './plan/goals/yearly/YearlyCosts'
import { Playbook } from './plan/payday/Playbook'

/** The pages a tap deeper from Plan. */
const DEEPER: LinkRow[] = [
  {
    to: paths.pay(),
    label: 'Your pay',
    icon: 'moneyIn',
    detail: 'The pay Leeway found, confirm or change it, and your paystub',
  },
  {
    to: paths.cardPayoff(),
    label: 'Paying off your cards',
    icon: 'card',
    detail: 'When each card is clear and the interest each plan saves',
  },
]

export function Plan() {
  const { editing, open, close } = useGoalEditing()
  return (
    <Shell columns>
      <h1>Plan</h1>
      <Playbook />
      <CashFlowCard />
      <GoalsLead />
      <AffordCheck onSaveFor={(draft) => open({ goal: null, kind: 'purchase', draft })} />
      <YearlyCosts />
      <LinkRows label="More on your pay and cards" rows={DEEPER} />
      {/* Last, as every goal runs across the page under the columns on a wide screen. */}
      <GoalsSection editing={editing} onOpen={open} onClose={close} />
    </Shell>
  )
}
