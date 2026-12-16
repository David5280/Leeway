// Syncing the banks now, from anywhere: the header's Sync button and Settings,
// Banks both use this one hook, so they share one sync and one "last synced".
// It runs the same free pull Leeway makes on its own schedule (sync_banks);
// nothing here asks Plaid for a paid refresh.

import { useIsMutating } from '@tanstack/react-query'
import type { Connection, Output } from '../../api/client'
import { useAction, useActionMutation } from '../../api/hooks'
import { useApp } from '../../lib/app'
import { timeAgo } from '../../lib/format'

/** The key every sync_banks call runs under, so a sync started anywhere shows everywhere. */
export const SYNC_KEY = ['mutation', 'sync_banks'] as const

export interface SyncBanks {
  /** Whether there is a bank to sync: bank keys set and at least one bank connected. */
  available: boolean
  /** True while a sync runs, whichever button started it. */
  syncing: boolean
  /** When the banks last synced: the newest of each bank's last sync, or null if none has. */
  lastSyncedAt: string | null
  /** Starts a sync. */
  run: () => void
  /** The last sync this button ran, bank by bank. */
  result: Output<'sync_banks'> | undefined
  error: Error | null
}

/** The newest last sync across the banks, as an ISO time; null when none has synced. */
export function newestSync(
  connections: readonly Pick<Connection, 'lastSyncedAt'>[],
): string | null {
  return connections.reduce<string | null>((newest, { lastSyncedAt: at }) => {
    if (at === null) return newest
    return newest === null || at > newest ? at : newest
  }, null)
}

/** What the button says it does and when it last did it: "Sync banks, last synced 2 min ago". */
export function syncLabel(sync: Pick<SyncBanks, 'syncing' | 'lastSyncedAt'>, now?: number): string {
  if (sync.syncing) return 'Syncing banks'
  return `Sync banks, last synced ${timeAgo(sync.lastSyncedAt, now)}`
}

export function useSyncBanks(): SyncBanks {
  const { status } = useApp()
  const connections = useAction('list_connections', undefined, { enabled: status.bank !== null })
  const sync = useActionMutation('sync_banks', SYNC_KEY)
  const running = useIsMutating({ mutationKey: SYNC_KEY }) > 0
  const list = connections.data ?? []
  return {
    available: status.bank !== null && list.length > 0,
    syncing: running,
    lastSyncedAt: newestSync(list),
    run: () => sync.mutate({}),
    result: sync.data,
    error: connections.error ?? sync.error,
  }
}
