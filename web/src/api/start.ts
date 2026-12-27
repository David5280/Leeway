// The first thing the app asks its server. One answer says whether anyone is
// signed in and, if so, who and with which settings, so what those two
// questions would bring is put where they keep it and neither is asked.

import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { auth, type Status } from './client'
import { SETTINGS_KEY } from './settings'

/** Where the signed-in owner is kept. */
export const ME_KEY = ['me']

/** The server's status, read as the app starts. */
export async function readStatus(client: QueryClient): Promise<Status> {
  const { session, ...status } = await auth.status()
  // Only what is not known yet: a later read must not undo a change being saved.
  const keep = (key: QueryKey, value: unknown) =>
    client.setQueryData(key, (known: unknown) => known ?? value)
  if (session) {
    keep(ME_KEY, { owner: session.owner })
    keep(SETTINGS_KEY, session.settings)
  }
  return status
}
