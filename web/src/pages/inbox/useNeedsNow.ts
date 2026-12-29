// Everything that needs the owner now, worst first: account alerts, then banks
// that stopped syncing, budgets, transactions to sort and this month's AI
// spending alert. Unlike Home's few rows, nothing hidden there is left out.

import type { AccountAlert, Output } from '../../api/client'
import { useAction } from '../../api/hooks'
import { useApp } from '../../lib/app'
import { useLimitWarning } from '../../lib/useLimitWarning'
import { headsUpItems, type HeadsUpItem } from '../../widgets/headsUp'

export interface NeedsNow {
  alerts: AccountAlert[]
  others: HeadsUpItem[]
  aiAlert: Output<'get_ai_usage'>['alert']
  /** How many things that is in all. */
  count: number
}

/** Null until the alerts and the budget have answered, with what went wrong if either failed. */
export function useNeedsNow(): { now: NeedsNow | null; error: Error | null } {
  const { money } = useApp()
  const alerts = useAction('list_alerts')
  const budget = useAction('get_budget', { offset: 0 })
  const connections = useAction('list_connections')
  const aiAlert = useAction('get_ai_usage').data?.alert ?? null
  const limit = useLimitWarning()
  if (!alerts.data || !budget.data) return { now: null, error: alerts.error ?? budget.error }
  // The account alerts have rows of their own, so they are not listed again here.
  const others = headsUpItems({
    accountAlerts: [],
    connections: connections.data ?? [],
    limitWarning: limit.warning,
    budget: budget.data,
    money,
  })
  const count = alerts.data.length + others.length + (aiAlert ? 1 : 0)
  return { now: { alerts: alerts.data, others, aiAlert, count }, error: null }
}
