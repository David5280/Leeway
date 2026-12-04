// Your pay, a section of Plan: the paycheck Leeway found (or the one
// entered), with a tap to confirm or change it, then what the newest paystub
// shows. Importing or redoing a paystub stays in Settings, linked from here.

import { Shell } from '../components/Shell'
import { PayCard } from './plan/payday/PayCard'
import { PaystubCard } from './plan/payday/PaystubCard'
import { PLAN_SECTIONS } from './plan/sections'

export function YourPayPage() {
  return (
    <Shell sections={PLAN_SECTIONS}>
      <h1>Your pay</h1>
      <PayCard />
      <PaystubCard />
    </Shell>
  )
}
