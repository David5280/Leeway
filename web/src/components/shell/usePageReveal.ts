// Whether a page is ready to show. A page arrives whole: while its data is
// still coming for the first time, the shell keeps its cards out of sight and
// shows the large wheel instead (Shell.tsx), so nothing pops in a piece at a
// time. A page whose data is already in hand shows at once. Data being
// refreshed in the background never holds a page back, and neither does
// anything loaded after the page has shown, such as a drill opening.

import { useQueryClient, type Query, type QueryClient } from '@tanstack/react-query'
import { useState, useSyncExternalStore } from 'react'

/**
 * How long the page waits once its loads have ended, in case one of them
 * starts another (a load that needs the first one's answer).
 */
export const REVEAL_SETTLE_MS = 120

/** The longest a page is held back, so a load that never ends cannot hide it. */
export const REVEAL_CAP_MS = 8_000

/** A load with no answer yet: its first, not a refresh of data in hand. */
export function isFirstLoad(query: Query): boolean {
  return query.state.status === 'pending'
}

/** One arrival at a page, which shows once the first loads under way are done. */
export interface Arrival {
  place: string
  shown: () => boolean
  subscribe: (changed: () => void) => () => void
}

/**
 * Watches one arrival at `place`. React subscribes after the page's own
 * loads have started, so at that moment none under way means its data is in
 * hand. Otherwise it waits for them to end, then a short settle, or the cap.
 */
export function watchArrival(client: QueryClient, place: string): Arrival {
  let shown = false
  const loading = () => client.isFetching({ predicate: isFirstLoad }) > 0

  function subscribe(changed: () => void) {
    if (shown || !loading()) {
      shown = true
      return () => {}
    }
    let settle: ReturnType<typeof setTimeout> | undefined
    const show = () => {
      stop()
      shown = true
      changed()
    }
    const cap = setTimeout(show, REVEAL_CAP_MS)
    // Every change to any load lands here; only the end of the last one counts.
    const unwatch = client.getQueryCache().subscribe(() => {
      clearTimeout(settle)
      if (!loading()) settle = setTimeout(show, REVEAL_SETTLE_MS)
    })
    function stop() {
      clearTimeout(settle)
      clearTimeout(cap)
      unwatch()
    }
    return stop
  }

  return { place, shown: () => shown, subscribe }
}

/** Whether the page at `place` (its address) is ready to show; each new address waits anew. */
export function usePageReveal(place: string): boolean {
  const client = useQueryClient()
  const [arrival, setArrival] = useState(() => watchArrival(client, place))
  // A new address in the same frame is a new arrival.
  if (arrival.place !== place) setArrival(watchArrival(client, place))
  return useSyncExternalStore(arrival.subscribe, arrival.shown)
}
