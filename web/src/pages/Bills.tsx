// Bills and ahead, a section of Spending: everything that repeats, and what
// is coming. Checking until payday leads, as a line down through each bill
// due before it (plan/CashFlow.tsx), then which paycheck pays which bill
// (plan/PaycheckBills.tsx), the bills and subscriptions (plan/BillCards.tsx),
// the ones worth shopping around for (plan/ShopAround.tsx), and the six weeks
// ahead week by week (plan/Ahead.tsx).

import { Shell } from '../components/Shell'
import { AheadSection } from './plan/Ahead'
import { BillCards } from './plan/BillCards'
import { CashFlowCard } from './plan/CashFlow'
import { PaycheckBills } from './plan/PaycheckBills'
import { ShopAroundCard } from './plan/ShopAround'
import { useSpendingSections } from './spending/sections'

export function BillsPage() {
  return (
    <Shell columns sections={useSpendingSections()}>
      <h1>Bills and ahead</h1>
      <BillCards
        lead={
          <>
            <CashFlowCard />
            <PaycheckBills />
          </>
        }
        ahead={
          <>
            <ShopAroundCard />
            <AheadSection />
          </>
        }
      />
    </Shell>
  )
}
