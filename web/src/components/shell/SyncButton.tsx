// Sync now, on every screen: a round button in the phone's header beside the
// Inbox and Settings, and a row at the foot of the sidebar. Its arrows turn
// while the banks sync, so the motion says the one thing that is happening.
// Nothing shows until a bank is connected.

import { useSyncBanks, syncLabel } from '../bank/useSyncBanks'
import { timeAgo } from '../../lib/format'
import { Icon } from '../ui'

/** The arrows, turning while a sync runs. */
function SyncIcon({ syncing }: { syncing: boolean }) {
  return (
    <span className={syncing ? 'sync-icon is-syncing' : 'sync-icon'} aria-hidden="true">
      <Icon name="sync" size={20} />
    </span>
  )
}

/** The phone header's round Sync button; its name says when the banks last synced. */
export function SyncRound() {
  const sync = useSyncBanks()
  if (!sync.available) return null
  const label = syncLabel(sync)
  return (
    <button
      type="button"
      className="bell sync-button"
      aria-label={label}
      title={label}
      aria-busy={sync.syncing}
      disabled={sync.syncing}
      onClick={sync.run}
    >
      <SyncIcon syncing={sync.syncing} />
    </button>
  )
}

/** The sidebar's Sync row: its name, and under it when the banks last synced. */
export function SyncSideRow() {
  const sync = useSyncBanks()
  if (!sync.available) return null
  const when = sync.syncing ? 'Syncing now' : `Synced ${timeAgo(sync.lastSyncedAt)}`
  return (
    <button
      type="button"
      className="side-link sync-side"
      aria-label={syncLabel(sync)}
      aria-busy={sync.syncing}
      disabled={sync.syncing}
      onClick={sync.run}
    >
      <span className="side-icon">
        <SyncIcon syncing={sync.syncing} />
      </span>
      <span className="side-label sync-side-words">
        Sync now
        <span className="small muted">{when}</span>
      </span>
    </button>
  )
}
