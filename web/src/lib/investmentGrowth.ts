// How a holding has done, for every screen that lists one: its growth since
// money first went in, its own dividends counted, or while the trades don't
// say that, its gain on what the bank says was paid. Pure.

import type { BalanceOn } from '../../../server/src/domain/accountHistory'
import type { Growth } from '../../../server/src/domain/investments/growth'
import type { Output } from '../api/client'

export type Held = Output<'get_investments'>['accounts'][number]
export type Holding = Held['holdings'][number]

export interface HoldingGain {
  cents: number
  /** Of what was put into it, to one decimal place; null when that is nothing. */
  percent: number | null
}

/** Null for cash, and for a holding whose bank gives neither trades nor a cost. */
export function holdingGain(
  held: Held,
  { securityId, valueCents, gainCents }: Holding,
): HoldingGain | null {
  const cents = held.growth?.byHolding[securityId] ?? gainCents
  if (cents === null) return null
  const putIn = valueCents - cents
  return { cents, percent: putIn > 0 ? Math.round((cents / putIn) * 1000) / 10 : null }
}

/** What the account had made by each day known: nothing on the first, then its balance less all put in by then. */
export function growthByDay(
  balances: readonly BalanceOn[],
  { since, knownFrom, putInCents, deposits }: Growth,
): { date: string; cents: number }[] {
  const putInBy = (day: string) =>
    deposits.reduce((sum, { date, cents }) => (date > day ? sum - cents : sum), putInCents)
  return [
    { date: since, cents: 0 },
    ...balances
      .filter(({ date }) => date > since && date >= knownFrom)
      .map(({ date, balanceCents }) => ({ date, cents: balanceCents - putInBy(date) })),
  ]
}
