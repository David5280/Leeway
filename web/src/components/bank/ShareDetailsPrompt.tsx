// The one reconnect a login needs before its bank shares cards' due dates,
// minimums and rates, or what investments hold, asked for right where those
// details would show: on Bills, a card's page or an investment account's
// page. Heads up asks too, but it shows only its first few rows, so behind a
// handful of account alerts the ask never shows.

import type { Connection } from '../../api/client'
import { useAction } from '../../api/hooks'
import { useApp } from '../../lib/app'
import type { IconName } from '../ui'
import { detailsWaiting, shareDetailsText, type SharedDetail } from '../../widgets/headsUp'
import { Card } from '../design/Card'
import { SectionHead } from '../design/SectionHead'
import { bankName } from './linking'
import { ReconnectButton } from './ReconnectButton'

/** Each prompt's heading, by what it asks the bank to share. */
const HEADS: Record<SharedDetail, { title: string; icon: IconName }> = {
  liabilities: { title: 'Card due dates', icon: 'card' },
  investments: { title: 'Holdings', icon: 'growth' },
}

/**
 * A healthy login that has to be reconnected once to share `detail`, or any
 * detail it waits on.
 */
export function sharesDetailsOnReconnect(
  connection: Pick<Connection, 'status' | 'liabilities' | 'investments'>,
  detail?: SharedDetail,
): boolean {
  if (connection.status !== 'active') return false
  const waiting = detailsWaiting(connection)
  return detail ? waiting.includes(detail) : waiting.length > 0
}

/**
 * Each login still waiting on that reconnect to share `detail`, with its
 * button; nothing when none is. Pass `connectionIds` to ask only for those logins.
 */
export function ShareDetailsPrompt({
  detail,
  connectionIds,
}: {
  detail: SharedDetail
  connectionIds?: (string | null)[]
}) {
  const { status } = useApp()
  const connections = useAction('list_connections', undefined, { enabled: status.bank !== null })
  const waiting = (connections.data ?? []).filter(
    (c) => sharesDetailsOnReconnect(c, detail) && (!connectionIds || connectionIds.includes(c.id)),
  )
  if (waiting.length === 0) return null
  const { title, icon } = HEADS[detail]
  return (
    <Card static="list" label={title} className="stack-sm">
      <SectionHead icon={icon} title={title} />
      {waiting.map((connection) => (
        <div key={connection.id} className="list-row wrap">
          <span className="grow small">{shareDetailsText(connection, [detail])}</span>
          {/* Plaid asks for the added consent in its own short pane; the accounts stay as chosen. */}
          <ReconnectButton
            connectionId={connection.id}
            label={`Reconnect ${bankName(connection)}`}
            className="btn primary small"
          />
        </div>
      ))}
    </Card>
  )
}
