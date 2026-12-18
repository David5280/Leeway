// The Wealth tab's first page, Net worth: am I getting ahead? Net worth and
// its trend lead, then what it is made of, what you own and owe by kind of
// account, and what investments hold by kind of asset, then when the debts
// are gone (a row that opens Plan's Debts) and the home, car and loans you
// enter by hand, which count beside the bank's balances. How much you save
// follows: the share of pay a usual month saves, cash in checking that could
// earn more in savings, and money in and out by month. Retirement is its
// other section (wealth/sections.ts). Every account, with its own page and
// Compare accounts, is on Home, the first place the owner looks.

import { Navigate } from 'react-router-dom'
import { Shell } from '../components/Shell'
import { FlowsWidget } from '../widgets/Flows'
import { DebtsWidget } from '../widgets/Shortcuts'
import { useSelectedAccount } from './OldAddresses'
import { IdleCashCard } from './plan/IdleCash'
import { NetWorthSection } from './plan/NetWorth'
import { OwnedCard } from './plan/owned/OwnedCard'
import { SavingsRateCard } from './plan/SavingsRate'
import { InvestmentMixCard } from './wealth/InvestmentMixCard'
import { MakeupCard } from './wealth/MakeupCard'
import { WEALTH_SECTIONS } from './wealth/sections'

export function Wealth() {
  const selected = useSelectedAccount()
  if (selected) return <Navigate to={selected} replace />
  return (
    <Shell columns sections={WEALTH_SECTIONS}>
      <h1>Net worth</h1>
      <NetWorthSection />
      <MakeupCard />
      <InvestmentMixCard />
      <DebtsWidget />
      <OwnedCard />
      <SavingsRateCard />
      <IdleCashCard />
      <FlowsWidget />
    </Shell>
  )
}
