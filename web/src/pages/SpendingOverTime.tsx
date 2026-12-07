// Spending over time, a section of Spending: each of the
// last twelve budget periods as a bar against today's budgets, and as a row
// that opens Spending on that period (spending/trends/OverTime.tsx). The
// sections keep the period Spending was on (?period=).

import { Shell } from '../components/Shell'
import { useSpendingSections } from './spending/sections'
import { OverTime } from './spending/trends/OverTime'

export function SpendingOverTimePage() {
  return (
    <Shell sections={useSpendingSections()}>
      <h1>Spending over time</h1>
      <OverTime />
    </Shell>
  )
}
