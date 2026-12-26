// What the Inbox draws of the alerts it holds: one line for each kind, the
// one that came up most first, with a mark for each time along the days
// covered. So a balance that runs low before every payday shows as a pattern,
// not as rows to scroll past. Pure.

import { DAY_MS } from '../../../../server/src/lib/time'
import type { InboxItem } from '../../pages/inbox/InboxList'

export type AlertKind = InboxItem['kind']

export interface KindLine {
  kind: AlertKind
  /** When each came, as a share of the days covered: 0 the first, 1 today. Newest first. */
  times: number[]
}

export interface ComingBack {
  /** The days covered, up to today. */
  days: number
  lines: KindLine[]
}

/** The fewest days covered, so alerts from one busy morning do not fill the width. */
const LEAST_DAYS = 30

export function comingBack(items: InboxItem[], now: number): ComingBack {
  const agoOf = (item: InboxItem) => Math.max(0, now - new Date(item.createdAt).getTime()) / DAY_MS
  const days = Math.max(LEAST_DAYS, ...items.map((item) => Math.ceil(agoOf(item))))
  const byKind = new Map<AlertKind, number[]>()
  for (const item of items) {
    const times = byKind.get(item.kind) ?? []
    byKind.set(item.kind, [...times, 1 - agoOf(item) / days])
  }
  const lines = [...byKind].map(([kind, times]) => ({
    kind,
    times: times.sort((a, b) => b - a),
  }))
  // The latest first among kinds that came as often.
  lines.sort((a, b) => b.times.length - a.times.length || b.times[0]! - a.times[0]!)
  return { days, lines }
}

/** Running low this many days before a payday, or fewer, is running out ahead of it. */
export const BEFORE_PAYDAY_DAYS = 4
/** Times it has to happen, and the share of them just before payday, to call it a pattern. */
const PATTERN = { times: 3, share: 2 / 3 } as const

/**
 * Whether a balance keeps running low just before payday, which moving a bill
 * past payday would ease. Only times with a payday after them can tell.
 */
export function lowBeforePayday({ days, lines }: ComingBack): boolean {
  const timesOf = (kind: AlertKind) => lines.find((line) => line.kind === kind)?.times ?? []
  const paydays = timesOf('payday')
  const lows = timesOf('low_balance').filter((low) => paydays.some((payday) => payday > low))
  const justBefore = lows.filter((low) =>
    paydays.some((payday) => payday > low && (payday - low) * days <= BEFORE_PAYDAY_DAYS),
  )
  return lows.length >= PATTERN.times && justBefore.length >= lows.length * PATTERN.share
}
