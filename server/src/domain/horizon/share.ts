// How today's money is shared out once the owner has a say: more or less to
// the cards than the plan suggests, or a splurge the plan never saw. It says
// plainly what gives way, so a treat has a true price and never a lecture. Pure.
//
// A splurge comes out of fun money first, which costs nothing else. Then out
// of cash no plan covers, then what was going to savings, then what the cards
// were getting beyond what is due. Only what is left after all of that is
// money the owner does not have before payday: it would take a bill or
// groceries, and that is where Leeway says stop.
// More to the cards comes out of the same places, in the same order.

import type { MovesToday } from './moves.js'
import { Purse } from '../playbook/splitLine.js'

/** What the owner may decide about today's money. */
export interface TodayChoice {
  /** To the cards and loans in all; null leaves it as the plan has it. */
  toCardsCents: number | null
  /** Something they want to buy that the plan does not know of. */
  splurgeCents: number
}

/** Where a splurge's money comes from. */
export interface SplurgeCost {
  fromFunCents: number
  fromUnplannedCents: number
  fromSavingsCents: number
  fromCardsCents: number
  /** What nothing covers before payday: bills, essentials or payments due would go short by it. */
  beyondCents: number
}

export interface Shared {
  toCardsCents: number
  toSavingsCents: number
  funCents: number
  unplannedCents: number
  splurge: SplurgeCost
  /** The least and most that could go to the cards today once the splurge is bought. */
  cardsRange: { least: number; most: number }
}

type Now = Pick<MovesToday, 'moves' | 'funLeftCents' | 'unplannedCents'>

/** What today's moves send to one kind of place, and the part of it that cannot wait. */
function sentTo({ moves }: Now, kind: 'pay_debt' | 'save') {
  const sent = moves.filter((move) => move.kind === kind)
  return {
    cents: sent.reduce((sum, move) => sum + move.amountCents, 0),
    mustCents: sent.reduce((sum, move) => sum + move.mustCents, 0),
  }
}

/**
 * Today's money shared out by the owner's choice; see the top of this file.
 * The cards never take more than `owedCents`, all that is owed on them.
 */
export function shareOut(now: Now, choice: TodayChoice, owedCents = Infinity): Shared {
  const cards = sentTo(now, 'pay_debt')
  const fun = new Purse(now.funLeftCents)
  const unplanned = new Purse(now.unplannedCents)
  const savings = new Purse(sentTo(now, 'save').cents)
  const extra = new Purse(cards.cents - cards.mustCents)

  const wanted = Math.max(0, choice.splurgeCents)
  const fromFunCents = fun.take(wanted)
  const fromUnplannedCents = unplanned.take(wanted - fromFunCents)
  const fromSavingsCents = savings.take(wanted - fromFunCents - fromUnplannedCents)
  const before = fromFunCents + fromUnplannedCents + fromSavingsCents
  const fromCardsCents = extra.take(wanted - before)

  const planned = cards.mustCents + extra.left
  const spare = fun.left + unplanned.left + savings.left
  const most = Math.max(planned, Math.min(planned + spare, owedCents))
  const picked = choice.toCardsCents ?? planned
  const toCardsCents = Math.min(most, Math.max(cards.mustCents, picked))
  // More to the cards takes from the others in turn; less of it is theirs to spend.
  let more = Math.max(0, toCardsCents - planned)
  for (const purse of [fun, unplanned, savings]) more -= purse.take(more)
  return {
    toCardsCents,
    toSavingsCents: savings.left,
    funCents: fun.left + Math.max(0, planned - toCardsCents),
    unplannedCents: unplanned.left,
    splurge: {
      fromFunCents,
      fromUnplannedCents,
      fromSavingsCents,
      fromCardsCents,
      beyondCents: wanted - before - fromCardsCents,
    },
    cardsRange: { least: cards.mustCents, most },
  }
}
