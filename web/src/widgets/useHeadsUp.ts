// What Heads up on Home says right now: the first few rows of everything that
// needs the owner, less what they hid from Home, and how many more wait in the
// Inbox. Read the same way by the Heads up card and the new Home.

import type { Output } from '../api/client'
import { useHomeAlerts, type HomeAlerts } from '../api/homeAlerts'
import { useAction } from '../api/hooks'
import { ALERT_ROWS, moreAlerts } from '../lib/alertRows'
import { useApp } from '../lib/app'
import { useLimitWarning } from '../lib/useLimitWarning'
import { headsUpItems, type HeadsUpBudget, type HeadsUpItem } from './headsUp'

/** The home list while it cannot be read: the other rows still show. */
const NOTHING_HIDDEN: HomeAlerts = { alerts: [], hidden: 0, hiddenItems: [] }

export interface HeadsUp {
  /** The rows to show, worst first. */
  items: HeadsUpItem[]
  /** This month's AI spending alert, when it has a place among the first few. */
  aiAlert: Output<'get_ai_usage'>['alert']
  /** What the rows leave out; null when every row shows. */
  foot: string | null
  /** Whether there is a single row, so the whole of it goes when that is hidden. */
  only: boolean
}

/**
 * Null while nothing needs the owner, and until every source has answered (or
 * failed), so rows never flash in and out as the page loads and one the owner
 * hid never shows for a moment.
 */
export function useHeadsUp(budget: HeadsUpBudget | undefined): HeadsUp | null {
  const { money } = useApp()
  const connections = useAction('list_connections')
  const aiUsage = useAction('get_ai_usage')
  // Every account alert less those put away, and the other rows hidden today.
  const homeList = useHomeAlerts()
  const limit = useLimitWarning()
  const waiting = connections.isPending || homeList.isPending || aiUsage.isPending || limit.waiting
  if (waiting || !budget) return null

  const { alerts, hidden, hiddenItems } = homeList.data ?? NOTHING_HIDDEN
  const every = headsUpItems({
    accountAlerts: alerts,
    connections: connections.data ?? [],
    limitWarning: limit.warning,
    budget,
    money,
  })
  const items = every.filter((item) => !hiddenItems.includes(item.key))
  return firstFew(items, aiUsage.data?.alert ?? null, hidden + every.length - items.length)
}

/** What home shows of everything that needs the owner, `away` of it hidden from there. */
function firstFew(items: HeadsUpItem[], aiAlert: HeadsUp['aiAlert'], away: number): HeadsUp | null {
  const total = items.length + (aiAlert ? 1 : 0)
  if (total === 0) return null
  return {
    items: items.slice(0, ALERT_ROWS),
    aiAlert: items.length < ALERT_ROWS ? aiAlert : null,
    foot: headsUpFoot(total - ALERT_ROWS, away),
    only: total === 1,
  }
}

/**
 * The rows past the first few, and those hidden from Home, which the Inbox
 * still lists. Null when every row shows.
 */
function headsUpFoot(more: number, away: number): string | null {
  const parts = [more > 0 && moreAlerts(more), away > 0 && `${away} hidden from Home`]
  const said = parts.filter((part) => part !== false)
  return said.length > 0 ? `${said.join(', ')}.` : null
}
