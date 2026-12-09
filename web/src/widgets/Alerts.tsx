// "Heads up": the top few of what needs the owner now, worst first, in one
// compact card at the very top of Home, and nothing at all when nothing
// does: account alerts, banks that stopped syncing, budgets, transactions to
// sort, then this month's AI spending alert. Every row can be hidden from
// Home; the Inbox keeps them all, with everything earlier under it, read and
// unread, and the card's foot says how many wait there.

import { Link } from 'react-router-dom'
import { useHomeAlerts } from '../api/homeAlerts'
import { useAction } from '../api/hooks'
import { HideableRow, type HomeHide } from '../components/AccountAlerts'
import { AiSpendAlert } from '../components/AiSpendAlert'
import { Card } from '../components/design/Card'
import { Icon } from '../components/ui'
import { useApp } from '../lib/app'
import { ALERT_ROWS, moreAlerts } from '../lib/alertRows'
import { paths } from '../routes'
import { headsUpItems, headsUpTint, type HeadsUpBudget, type HeadsUpItem } from './headsUp'
import type { WidgetProps } from './types'

/**
 * What Heads up lists for this budget, worst first (headsUpItems), as the
 * server last said, less what the owner hid from Home, and how many that is.
 * `ready` once the banks and the home list have answered (or failed), so a
 * row the owner hid never shows for a moment while the page loads.
 */
function useHeadsUpItems(budget: HeadsUpBudget): {
  items: HeadsUpItem[]
  away: number
  ready: boolean
} {
  const { money } = useApp()
  const connections = useAction('list_connections')
  // The home list: every account alert less those put away, and the other rows hidden today.
  const homeList = useHomeAlerts()
  const home = homeList.data
  const hiddenItems = new Set(home?.hiddenItems)
  const every = headsUpItems({
    accountAlerts: home?.alerts ?? [],
    connections: connections.data ?? [],
    budget,
    money,
  })
  const items = every.filter((item) => !hiddenItems.has(item.key))
  const ready = !connections.isPending && !homeList.isPending
  return { items, away: (home?.hidden ?? 0) + every.length - items.length, ready }
}

export function AlertsWidget({ budget }: WidgetProps) {
  const aiUsage = useAction('get_ai_usage')
  const aiAlert = aiUsage.data?.alert
  const { items, away, ready } = useHeadsUpItems(budget)
  const total = items.length + (aiAlert ? 1 : 0)
  // Nothing to say is said by saying nothing: no card until something needs
  // the owner, and none until every source has answered, so rows never flash
  // in and out as the page loads.
  if (!ready || aiUsage.isPending || total === 0) return null
  const foot = headsUpFoot(total - ALERT_ROWS, away)
  return (
    <Card static="list" label="Heads up" className={`tight ${headsUpTint(items)}`}>
      {/* With another row left, hiding the last hideable row keeps the card. */}
      <HeadsUpRows items={items.slice(0, ALERT_ROWS)} hideable={{ regionStays: total > 1 }} />
      {aiAlert && items.length < ALERT_ROWS && <AiSpendAlert alert={aiAlert} linked />}
      {foot && (
        <div className="row-between" style={{ padding: '4px 14px 8px' }}>
          <span className="small muted">{foot}</span>
          {/* A real 44px box, so its tap never reaches up into the last row. */}
          <Link to={paths.inbox()} className="linkbtn small tap">
            See all in Inbox
          </Link>
        </div>
      )}
    </Card>
  )
}

/**
 * The card's foot: the rows past the first few, and those hidden from Home,
 * which the Inbox still lists. Null when every row shows.
 */
export function headsUpFoot(more: number, away: number): string | null {
  const parts = [more > 0 && moreAlerts(more), away > 0 && `${away} hidden from Home`]
  const said = parts.filter((part) => part !== false)
  return said.length > 0 ? `${said.join(', ')}.` : null
}

/** What a row's hide button puts away: its account alert, or the row itself by its key. */
const homeHide = (item: HeadsUpItem): HomeHide =>
  item.alert ? { alert: item.alert } : { key: item.key, text: item.text }

/**
 * Heads-up items as rows, each opening where it can be dealt with. On the home
 * screen (`hideable`), each row also has a button that hides it there;
 * `regionStays` says whether the card outlives its last such row.
 */
export function HeadsUpRows({
  items,
  hideable,
}: {
  items: HeadsUpItem[]
  hideable?: { regionStays: boolean }
}) {
  return (
    <>
      {items.map((item) => (
        <HideableRow
          key={item.key}
          hide={hideable ? homeHide(item) : undefined}
          regionStays={hideable?.regionStays}
        >
          <Link to={item.to} className="alert-row clickrow">
            <span className={`alert-icon ${item.tone === 'warn' ? '' : item.tone}`}>
              <Icon name={item.tone === 'info' ? 'info' : 'warn'} size={16} />
            </span>
            <span className="grow">{item.text}</span>
            <span className="small muted strong hide-sm eyebrow">{item.level}</span>
          </Link>
        </HideableRow>
      ))}
    </>
  )
}
