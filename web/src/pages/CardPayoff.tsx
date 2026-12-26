// Paying off your debts, a section of Plan: the cards that answer whether they
// are going down, what they cost and when they are gone (plan/cards/DebtCards.tsx).
// Settings keeps only the choice of plan; this is where the plans are compared
// with real figures, in bars more than words.

import { Shell } from '../components/Shell'
import { DebtCards } from './plan/cards/DebtCards'
import { PLAN_SECTIONS } from './plan/sections'

export function CardPayoffPage() {
  return (
    <Shell columns sections={PLAN_SECTIONS}>
      <h1>Paying off your debts</h1>
      <DebtCards />
    </Shell>
  )
}
