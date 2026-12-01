// The one reconnect a login needs before its bank shares cards' due dates,
// minimums and rates, asked for right where those details would show: on
// Bills and on a card's own page. Heads up asks too, but it shows only its
// first few rows, so behind a handful of account alerts the ask never shows.

import type { Connection } from '../../api/client'
import { useAction } from '../../api/hooks'
import { useApp } from '../../lib/app'
import { shareDetailsText } from '../../widgets/headsUp'
import { Card } from '../design/Card'
import { SectionHead } from '../design/SectionHead'
import { bankName } from './linking'
import { ReconnectButton } from './ReconnectButton'

/** A healthy login that has to be reconnected once to share card and loan details. */
export const sharesDetailsOnReconnect = (connection: Pick<Connection, 'status' | 'liabilities'>) =>
  connection.status === 'active' && connection.liabilities === 'needs_consent'

/**
 * Each login still waiting on that reconnect, with its button; nothing when
 * none is. Pass `connectionIds` to ask only for those logins.
 */
export function ShareDetailsPrompt({ connectionIds }: { connectionIds?: (string | null)[] }) {
  const { status } = useApp()
  const connections = useAction('list_connections', undefined, { enabled: status.bank !== null })
  const waiting = (connections.data ?? []).filter(
    (c) => sharesDetailsOnReconnect(c) && (!connectionIds || connectionIds.includes(c.id)),
  )
  if (waiting.length === 0) return null
  return (
    <Card static="list" label="Card due dates" className="stack-sm">
      <SectionHead icon="card" title="Card due dates" />
      {waiting.map((connection) => (
        <div key={connection.id} className="list-row wrap">
          <span className="grow small">{shareDetailsText(connection)}</span>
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
