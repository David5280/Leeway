// Retirement, a section of Wealth: the projection, pensions, paystub
// import and the assumptions behind them (plan/retirement/RetirementSection.tsx).

import { Shell } from '../components/Shell'
import { RetirementSection } from './plan/retirement/RetirementSection'
import { WEALTH_SECTIONS } from './wealth/sections'

export function RetirementPage() {
  return (
    <Shell sections={WEALTH_SECTIONS}>
      <h1>Retirement</h1>
      <RetirementSection />
    </Shell>
  )
}
