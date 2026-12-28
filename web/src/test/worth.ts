// A day of net worth history as get_net_worth answers it, owned and owed apart,
// and what moved net worth as get_worth_moves does.

import type { NetWorth } from '../api/client'
import type { WorthMoves } from '../lib/worthMoves'

export function worthPoint(
  date: string,
  netWorthCents: number,
  liabilitiesCents = 0,
): NetWorth['history'][number] {
  return { date, netWorthCents, assetsCents: netWorthCents + liabilitiesCents, liabilitiesCents }
}

/** Investments grew by more than the cards did, so the total hides them. */
export const worthMoves = (fields: Partial<WorthMoves> = {}): WorthMoves => ({
  ...{ since: '2026-10-01', beforeCents: 8_000_000, nowCents: 8_200_000 },
  ...{ marketCents: 600_000, addedCents: 0, cashCents: 50_000 },
  ...{ owedCents: -450_000, otherCents: 0, unseenDeposits: false },
  ...fields,
})
