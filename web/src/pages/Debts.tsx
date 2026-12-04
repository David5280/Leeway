// Debts and payoff, a section of Wealth: what the cards cost in interest,
// each card's and loan's terms, and how fast each strategy clears them.

import { Shell } from '../components/Shell'
import { DebtsSection } from './plan/Debts'
import { WEALTH_SECTIONS } from './wealth/sections'

export function DebtsPage() {
  return (
    <Shell sections={WEALTH_SECTIONS}>
      <h1>Debts</h1>
      <DebtsSection />
    </Shell>
  )
}
