// The Wealth tab's overview: am I getting ahead? Net worth and its trend
// lead, then what it is made of, what you own and owe by kind of account,
// and what investments hold by kind of asset, then a card each for saving,
// debt payoff and idle cash (wealth/Glance.tsx).
// How much you save, debts, retirement, things entered by hand and cash
// that could earn more are its other sections (wealth/sections.ts). Every
// account, with its own page and Compare accounts, is on Home, the first
// place the owner looks.

import { Navigate } from 'react-router-dom'
import { Shell } from '../components/Shell'
import { DebtsWidget } from '../widgets/Shortcuts'
import { useSelectedAccount } from './OldAddresses'
import { NetWorthSection } from './plan/NetWorth'
import { InvestmentMixCard } from './wealth/InvestmentMixCard'
import { MakeupCard } from './wealth/MakeupCard'
import { IdleCashGlance, SavingGlance } from './wealth/Glance'
import { WEALTH_SECTIONS } from './wealth/sections'

export function Wealth() {
  const selected = useSelectedAccount()
  if (selected) return <Navigate to={selected} replace />
  return (
    <Shell columns sections={WEALTH_SECTIONS}>
      <h1>Wealth</h1>
      <NetWorthSection />
      <MakeupCard />
      <InvestmentMixCard />
      <SavingGlance />
      <DebtsWidget />
      <IdleCashGlance />
    </Shell>
  )
}
