// How much you save, a section of Wealth: the share of pay a usual month
// saves (plan/SavingsRate.tsx), cash in checking that could earn more in
// savings (plan/IdleCash.tsx), then money in and out by month, the monthly
// picture of what is kept (widgets/Flows.tsx).

import { Shell } from '../components/Shell'
import { FlowsWidget } from '../widgets/Flows'
import { IdleCashCard } from './plan/IdleCash'
import { SavingsRateCard } from './plan/SavingsRate'
import { WEALTH_SECTIONS } from './wealth/sections'

export function SavingsPage() {
  return (
    <Shell columns sections={WEALTH_SECTIONS}>
      <h1>How much you save</h1>
      <SavingsRateCard />
      <IdleCashCard />
      <FlowsWidget />
    </Shell>
  )
}
