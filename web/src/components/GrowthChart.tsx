// What an investment account has made, day by day, since money first went in.
// What was put in is left out on every day, so a deposit draws no jump.
// Nothing until there are days to draw.

import type { Growth } from '../../../server/src/domain/investments/growth'
import { useAction } from '../api/hooks'
import { useApp } from '../lib/app'
import { longDate } from '../lib/format'
import { growthByDay } from '../lib/investmentGrowth'
import { LineChart } from './charts/LineChart'

export function GrowthChart({ accountId, growth }: { accountId: string; growth: Growth }) {
  const { money, settings } = useApp()
  const past = useAction('get_account_history', { accountId }).data?.points ?? []
  const points = growthByDay(past, growth)
  if (points.length < 3) return null
  return (
    <LineChart
      points={points}
      label="What it has made so far"
      description={`Nothing on ${longDate(growth.since, settings.locale)}, and ${money(points.at(-1)!.cents)} now, with what was put in left out.`}
    />
  )
}
