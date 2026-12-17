// Spending over time, a section of Spending: each of the last twelve budget
// periods as a bar against today's budgets, where the most went in the period
// picked, and a row for each period that picks it
// (spending/trends/OverTime.tsx). The period rides in the query (?period=),
// which the sections keep, so Spending opens on the period picked here.

import { useAction } from '../api/hooks'
import { Shell } from '../components/Shell'
import { useApp } from '../lib/app'
import { periodLabel, periodWord } from '../lib/format'
import { periodDistance, useSpendingPeriod } from './spending/period'
import { useSpendingSections } from './spending/sections'
import { OverTime } from './spending/trends/OverTime'

export function SpendingOverTimePage() {
  const [period] = useSpendingPeriod()
  const { settings } = useApp()
  // The same read Spending made, so the dates come from its cache.
  const budget = useAction('get_budget', { offset: period })
  const when = budget.data
    ? periodLabel(budget.data.period.start, budget.data.period.end, settings.locale)
    : periodDistance(period, periodWord(settings.period.kind))
  return (
    <Shell columns sections={useSpendingSections()}>
      <h1>Spending over time</h1>
      <OverTime period={period} when={when} />
    </Shell>
  )
}
