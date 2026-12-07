// The Inbox, from the header's bell: what needs the owner now at the top
// (NeedsYouNow), then every alert as it happened, newest first, then what
// Leeway watches for. Opening an earlier alert marks it read and goes to the
// screen that explains it; dismissing takes it away at once, and puts it back
// with the reason if the server refuses (api/dismissNotification.ts). Unread means not yet
// opened or marked read, cleared or not: the bell counts the same, and Mark
// all read shows while any is.

import { Link } from 'react-router-dom'
import type { Output } from '../api/client'
import { useDismissNotification } from '../api/dismissNotification'
import { useAction, useActionMutation } from '../api/hooks'
import { useBellCount } from '../components/Bell'
import { Shell } from '../components/Shell'
import { Card } from '../components/design/Card'
import { ErrorNote, LoadingOrError } from '../components/ui'
import { timeAgo } from '../lib/format'
import { NeedsYouNow } from './inbox/NeedsYouNow'
import { WhatLeewayWatches } from './inbox/WhatLeewayWatches'
import { settingsPath } from './settings/paths'

export type InboxItem = Output<'list_notifications'>['items'][number]

export function Inbox() {
  const inbox = useAction('list_notifications')
  const markRead = useActionMutation('mark_notifications_read')
  const unread = inbox.data?.unread ?? 0
  useBellCount(inbox.data?.unread)
  return (
    <Shell>
      <h1>Inbox</h1>
      <h2>Needs you now</h2>
      <NeedsYouNow />
      <div className="inbox-head">
        <h2>Earlier</h2>
        {unread > 0 && (
          <button
            type="button"
            className="btn ghost small"
            disabled={markRead.isPending}
            onClick={() => markRead.mutate({})}
          >
            Mark all read
          </button>
        )}
      </div>
      <Card static="list" label="Notifications" className="tight">
        {inbox.data ? (
          <InboxList items={inbox.data.items} />
        ) : (
          <div className="empty">
            <LoadingOrError error={inbox.error} label="Loading the inbox" />
          </div>
        )}
      </Card>
      <ErrorNote error={markRead.error} />
      <p className="small muted">
        Choose what comes here, and what reaches your phone, in{' '}
        <Link to={settingsPath('notifications')}>Settings, then Notifications</Link>.
      </p>
      <WhatLeewayWatches />
    </Shell>
  )
}

function InboxList({ items }: { items: InboxItem[] }) {
  // Kept here, not on a row: the row is gone before the server answers, and a
  // refusal must still be told.
  const dismiss = useDismissNotification()
  const refused = dismiss.error && dismiss.variables && (
    <p className="notice error" role="alert">
      Could not dismiss {dismiss.variables.title}. {dismiss.error.message}
    </p>
  )
  if (items.length === 0) {
    return refused || <p className="empty">Nothing earlier. Alerts show here as they happen.</p>
  }
  return (
    <>
      {refused}
      <ul className="inbox-list">
        {items.map((item) => (
          <InboxRow key={item.id} item={item} onDismiss={() => dismiss.mutate(item)} />
        ))}
      </ul>
    </>
  )
}

function InboxRow({ item, onDismiss }: { item: InboxItem; onDismiss: () => void }) {
  const markRead = useActionMutation('mark_notifications_read')
  const unread = item.readAt === null
  const when = timeAgo(new Date(item.createdAt).toISOString())
  // The message names the account, budget or bill, so each row's buttons read apart.
  const about = `${item.title}: ${item.message}`
  return (
    <li className={unread ? 'inbox-item unread' : 'inbox-item'}>
      <div className="inbox-text">
        <span className="inbox-title">
          {unread && <span className="visually-hidden">Unread: </span>}
          {item.title}
          {item.resolvedAt !== null && <span className="badge">Cleared</span>}
        </span>
        <span>{item.message}</span>
        <span className="small muted">{when}</span>
      </div>
      <div className="inbox-actions">
        <Link
          to={item.link}
          className="btn ghost small"
          aria-label={`Open ${about}`}
          onClick={() => {
            if (unread) markRead.mutate({ ids: [item.id] })
          }}
        >
          Open
        </Link>
        <button
          type="button"
          className="btn ghost small"
          aria-label={`Dismiss ${about}`}
          onClick={onDismiss}
        >
          Dismiss
        </button>
      </div>
    </li>
  )
}
