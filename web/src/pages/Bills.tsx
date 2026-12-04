// Bills and subscriptions, a section of Spending: what is due and when,
// and repeating charges found in history (plan/Bills.tsx). "?bill=<id>" opens
// straight onto that bill's form (paths.bills).

import { Shell } from '../components/Shell'
import { BillsSection } from './plan/Bills'
import { useSpendingSections } from './spending/sections'

export function BillsPage() {
  return (
    <Shell sections={useSpendingSections()}>
      <h1>Bills</h1>
      <BillsSection />
    </Shell>
  )
}
