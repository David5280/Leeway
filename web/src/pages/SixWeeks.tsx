// The six weeks ahead, a section of Plan, also opened from Home's Paycheck
// by paycheck: paydays, bills due and, with
// a calendar linked, the events likely to cost money, week by week, then
// recent and coming trips (plan/Ahead.tsx).

import { Shell } from '../components/Shell'
import { AheadSection } from './plan/Ahead'
import { PLAN_SECTIONS } from './plan/sections'

export function SixWeeksPage() {
  return (
    <Shell sections={PLAN_SECTIONS}>
      <h1>Six weeks ahead</h1>
      <AheadSection />
    </Shell>
  )
}
