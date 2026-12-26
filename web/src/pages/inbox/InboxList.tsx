// Earlier alerts, newest first, in the Inbox: opening one marks it read and
// goes to the screen that explains it; dismissing takes it away at once, and
// puts it back with the reason if the server refuses (api/dismissNotification.ts).

import { Link } from 'react-router-dom'
import type { Output } from '../../api/client'
import { useDismissNotification } from '../../api/dismissNotification'
import { useActionMutation } from '../../api/hooks'
import { ErrorNote } from '../../components/ui'
import { timeAgo } from '../../lib/format'

export type InboxItem = Output<'list_notifications'>['items'][number]

/** Marks every alert read, offered while any is not. */
export function MarkAllRead({ unread }: { unread: number }) {
  const markRead = useActionMutation('mark_notifications_read')
  if (unread === 0) return null
  return (
    <>
      <button
        type="button"
        className="btn ghost small"
        disabled={markRead.isPending}
        onClick={() => markRead.mutate({})}
      >
        Mark all read
      </button>
      <ErrorNote error={markRead.error} />
    </>
  )
}

/** Every alert as it happened, each to open or dismiss. */
export function InboxList({ items }: { items: InboxItem[] }) {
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
