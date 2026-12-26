// "Heads up": the top few of what needs the owner now, worst first, in one
// compact card at the very top of Home, and nothing at all when nothing
// does: account alerts, banks that stopped syncing, budgets, transactions to
// sort, then this month's AI spending alert. Every row can be hidden from
// Home; the Inbox keeps them all, with everything earlier under it, read and
// unread, and the card's foot says how many wait there.

import { Link } from 'react-router-dom'
import { HideableRow, type HomeHide } from '../components/AccountAlerts'
import { AiSpendAlert } from '../components/AiSpendAlert'
import { Card } from '../components/design/Card'
import { Icon } from '../components/ui'
import { paths } from '../routes'
import { headsUpTint, type HeadsUpItem } from './headsUp'
import type { WidgetProps } from './types'
import { useHeadsUp, type HeadsUp } from './useHeadsUp'

export function AlertsWidget({ budget }: WidgetProps) {
  const headsUp = useHeadsUp(budget)
  if (!headsUp) return null
  return (
    <Card static="list" label="Heads up" className={`tight ${headsUpTint(headsUp.items)}`}>
      <HeadsUpList headsUp={headsUp} />
    </Card>
  )
}

/** The rows home shows, each with its hide button, and the way to the rest. */
export function HeadsUpList({ headsUp: { items, aiAlert, foot, only } }: { headsUp: HeadsUp }) {
  return (
    <>
      {/* With another row left, hiding the last hideable row keeps the card. */}
      <HeadsUpRows items={items} hideable={{ regionStays: !only }} />
      {aiAlert && <AiSpendAlert alert={aiAlert} linked />}
      {foot && (
        <div className="row-between" style={{ padding: '4px 14px 8px' }}>
          <span className="small muted">{foot}</span>
          {/* A real 44px box, so its tap never reaches up into the last row. */}
          <Link to={paths.inbox()} className="linkbtn small tap">
            See all in Inbox
          </Link>
        </div>
      )}
    </>
  )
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
