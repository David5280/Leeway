// What would bring the debt free date closer, from the owner's own spending:
// the few places a month's money goes that could give the most, each with an
// amount they could live with, and what freeing it does. Worked out at their
// usual pace, by the very look ahead every other date comes from. Interest on
// new purchases is no lever here, as that pace never counted it as spent
// (WhatToPayWith.tsx says what it costs). Pure.

import {
  CARDS,
  lookAhead,
  lookAtUsual,
  type Ahead,
} from '../../../../server/src/domain/horizon/ahead'
import type { AvoidableFees } from '../../../../server/src/domain/avoidableFees'
import { lengthOf, type SpendingLately } from '../../../../server/src/domain/spendingDays'
import { perMonth } from '../../../../server/src/lib/periods'
import { paths } from '../../routes'
import type { Horizon } from '../outcome'
import { PARTS } from '../useArrival'

type Months = NonNullable<Horizon['ahead']>

/** One thing the owner could change, and the money it frees each month. */
export interface Lever {
  id: string
  name: string
  cents: number
  /** The page that shows what is in it, and what to call that; missing where there is none. */
  see?: { to: string; name: string }
}

/** What the levers are found in, beside the Horizon; each missing while it is not known. */
export interface LeverFacts {
  lately?: SpendingLately
  fees?: AvoidableFees
}

/** Less than this a month moves no date worth reading about. */
const LEAST_CENTS = 1_000
/** How many kinds of fun are looked at, and the part of each to give up: some, never all. */
const FUN_PLACES = 2
const FUN_SHARE = 0.25
/** The part of the big purchases for fun to give up; a vet or a repair is no choice. */
const BIG_SHARE = 0.5

/** A quarter less in each of the places most of the fun money goes, big purchases aside: they are a change of their own. */
function funLevers({ stretches, categories }: SpendingLately): Lever[] {
  const days = lengthOf(stretches.at(-1)!)
  return categories
    .filter((one) => one.job === 'fun' && one.usualSmallCents !== null)
    .map((one) => ({
      id: one.categoryId!,
      name: `A quarter less on ${one.name}`,
      cents: Math.round(perMonth(one.usualSmallCents!, days) * FUN_SHARE),
      see: { to: paths.category(one.categoryId!), name: one.name },
    }))
    .sort((a, b) => b.cents - a.cents)
    .slice(0, FUN_PLACES)
}

/** Every change worth trying, the one that frees the most first. */
export function leversOf({ usual }: Months, { lately, fees }: LeverFacts): Lever[] {
  const stillCharged = (fees?.fees ?? []).filter((fee) => fee.still)
  const feesCents = stillCharged.reduce((sum, fee) => sum + fee.totalCents, 0)
  const levers: Lever[] = [
    { id: 'sent', name: 'Stop sending money to other accounts', cents: usual?.sentAwayCents ?? 0 },
    {
      ...{ id: 'big', name: 'Half the big fun purchases' },
      cents: (usual?.bigFunCents ?? 0) * BIG_SHARE,
      see: { to: paths.year() + PARTS.bigThings, name: 'the year’s big purchases' },
    },
    ...(lately ? funLevers(lately) : []),
    { id: 'fees', name: 'Skip the bank fees', cents: feesCents / 12 },
  ]
  return levers
    .map((lever) => ({ ...lever, cents: Math.round(lever.cents) }))
    .filter((lever) => lever.cents >= LEAST_CENTS)
    .sort((a, b) => b.cents - a.cents)
}

/** The months ahead with this much more free each month: at the usual pace where it is known, else on the plan. */
export function monthsWith({ facts, choice, usual }: Months, freedCents: number): Ahead | null {
  if (usual) return lookAtUsual(facts, usual.monthlyCents + freedCents, choice)
  return lookAhead({ ...facts, monthlyCents: facts.monthlyCents + freedCents }, choice)
}

/** What freeing this much a month does to the debts. */
export interface Closer {
  /** The month they are gone, from now; null when they never are. */
  goneIn: number | null
  /** Null when there was no date to be sooner than. */
  monthsSooner: number | null
  /** Interest saved on the way; null without two ends to compare. */
  savedCents: number | null
}

export function closerWith(ahead: Months, freedCents: number): Closer {
  const [before, after] = [monthsWith(ahead, 0), monthsWith(ahead, freedCents)]
  const [was, goneIn] = [before?.doneIn[CARDS] ?? null, after?.doneIn[CARDS] ?? null]
  if (was === null || goneIn === null) return { goneIn, monthsSooner: null, savedCents: null }
  return {
    goneIn,
    monthsSooner: was - goneIn,
    savedCents: before!.interestCents - after!.interestCents,
  }
}
