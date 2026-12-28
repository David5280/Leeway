// The parts of a change in net worth as steps along one line, each from where
// the last one ended, for Wealth in both looks. Pure.

import type { Output } from '../api/client'

export type WorthMoves = NonNullable<Output<'get_worth_moves'>>

export interface Move {
  name: string
  cents: number
  /** Where its bar starts and how long it is, as shares of the whole line. */
  fromPercent: number
  widthPercent: number
}

/** Each part that moved net worth at all, the market first, as a step on one scale. */
export function movesOf(moves: WorthMoves): Move[] {
  const parts: [string, number][] = [
    ['The market', moves.marketCents],
    ['Put into investments', moves.addedCents],
    ['Cash in the bank', moves.cashCents],
    ['Cards and loans', moves.owedCents],
    ['Home, car and other things you own', moves.otherCents],
  ]
  const moved = parts.filter(([, cents]) => cents !== 0)
  // How far along each step ends, counted from where the first begins.
  const ends = moved.map((_, i) => moved.slice(0, i + 1).reduce((all, [, one]) => all + one, 0))
  const least = Math.min(0, ...ends)
  const span = Math.max(1, Math.max(0, ...ends) - least)
  return moved.map(([name, cents], i) => {
    const left = Math.min(ends[i]!, ends[i]! - cents)
    return {
      ...{ name, cents },
      fromPercent: ((left - least) / span) * 100,
      widthPercent: (Math.abs(cents) / span) * 100,
    }
  })
}
