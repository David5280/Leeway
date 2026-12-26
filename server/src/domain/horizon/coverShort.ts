// How the paychecks ahead help each other. Monthly bills bunch up: with pay
// every two weeks, one paycheck can have three of them due and the next none.
// So a paycheck that falls short is covered by money kept back for it: what is
// kept already, then what the ones before it can spare, the nearest first. Only
// what is still missing after that is really short. Pure, so the app works it
// out again as the owner decides.

import type { IsoDate } from '../../lib/dates.js'
import type { Stretch } from './stretches.js'

/** Money one paycheck keeps in checking for a later one. */
export interface Kept {
  /** The payday it is kept from; null for what this pay period's plan keeps already. */
  from: IsoDate | null
  /** The payday that falls short without it. */
  payday: IsoDate
  cents: number
}

export interface Covered {
  /** What each stretch leaves spare once the later ones are covered; below zero when nothing covers it. */
  spareCents: number[]
  kept: Kept[]
}

/**
 * What each stretch leaves once every paycheck after `heldCents` was kept has
 * what it needs. Only paychecks still to come give and take: today's own
 * money has its plan already, and `heldCents` is the part of it kept.
 */
export function coverShort(stretches: Stretch[], spares: number[], heldCents: number): Covered {
  const spareCents = [...spares]
  const kept: Kept[] = []
  let held = heldCents
  /** Moves what it can of what `index` lacks, and says where from. */
  const cover = (index: number, from: IsoDate | null, availableCents: number): number => {
    const cents = Math.min(-spareCents[index]!, availableCents)
    if (cents <= 0) return 0
    spareCents[index]! += cents
    kept.push({ from, payday: stretches[index]!.from, cents })
    return cents
  }
  stretches.forEach((stretch, index) => {
    if (!stretch.paid) return
    held -= cover(index, null, held)
    for (let before = index - 1; before >= 0 && stretches[before]!.paid; before -= 1) {
      spareCents[before]! -= cover(index, stretches[before]!.from, spareCents[before]!)
    }
  })
  return { spareCents, kept }
}

/**
 * What the paycheck before `payday` should keep for the ones from it on: what
 * they lack beyond what they can cover between them, and the first that does.
 */
export function neededFrom(
  stretches: Stretch[],
  spares: number[],
  payday: IsoDate,
): { cents: number; payday: IsoDate } | null {
  const from = stretches.findIndex((stretch) => stretch.paid && stretch.from >= payday)
  if (from === -1) return null
  const later = stretches.slice(from)
  const { spareCents } = coverShort(later, spares.slice(from), 0)
  const first = spareCents.findIndex((cents) => cents < 0)
  if (first === -1) return null
  const cents = spareCents.reduce((sum, spare) => sum + Math.max(0, -spare), 0)
  return { cents, payday: later[first]!.from }
}
