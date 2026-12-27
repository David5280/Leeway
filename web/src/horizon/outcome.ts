// What the owner's choices lead to, worked out in the browser as they drag,
// with the very functions the server used for the plan it sent. The Horizon's
// one source of truth is what get_horizon returned and the choice made since:
// everything on the page is worked out here from those two. Pure.

import type { Horizon } from '../../../server/src/domain/horizon/read'
import {
  lookAhead,
  lookAtUsual,
  paidOffBy,
  type Ahead,
} from '../../../server/src/domain/horizon/ahead'
import { coverShort, type Kept } from '../../../server/src/domain/horizon/coverShort'
import { addedLater } from '../../../server/src/domain/horizon/later'
import { laterFinishes, type LaterFinish } from '../../../server/src/domain/horizon/laterFinish'
import { shareOut, type Shared } from '../../../server/src/domain/horizon/share'
import { sparesAfter, tightestPaycheck } from '../../../server/src/domain/horizon/stretches'
import type { Band } from '../../../server/src/domain/retirement/projection'

export type { Ahead, Horizon, Shared }

/** What the owner has changed; null or 0 leaves that part as the plan has it. */
export interface Choice {
  toCardsCents: number | null
  splurgeCents: number
  /** Goal ids with the cards among them, first to last. */
  order: string[] | null
}

export const AS_PLANNED: Choice = { toCardsCents: null, splurgeCents: 0, order: null }

export interface Outcome {
  share: Shared
  /** What the plan sends to the cards today. */
  planToCardsCents: number
  /** Whether anything differs from the plan. */
  changed: boolean
  /** Owed on the cards and loans before anything is paid today. */
  owedCents: number
  /** The months ahead, and as the plan alone has them; null when there is too little to plan from. */
  ahead: {
    order: string[]
    now: Ahead
    planned: Ahead
    /** The same choice on what a usual month leaves; null when that is nothing, or not known. */
    usual: Ahead | null
  } | null
  /** The cards and loans today's payment clears, so nothing is due on them later. */
  paidOff: ReadonlySet<string>
  /** What each stretch leaves spare, what is kept for the ones that fall short, and the place of the paycheck with the least. */
  spareCents: number[]
  kept: Kept[]
  tightest: number | null
  /** Statements free of interest that a later paycheck can finish in time. */
  finishes: LaterFinish[]
  /** What the free money adds by retirement; null until there is a birth year. */
  addedBand: Band | null
  /** The same on what a usual month leaves; null too when that is nothing, or not known. */
  usualAddedBand: Band | null
}

/** All that is owed on the debts worked with, whether it charges interest yet or not. */
function owedOn(horizon: Horizon): number {
  const debts = horizon.ahead?.facts.debts ?? []
  return debts.reduce((sum, debt) => sum + Math.max(debt.paydownCents, debt.statementCents), 0)
}

/** Before a paycheck can be planned there are none ahead to show. */
const NO_PAYCHECKS: NonNullable<Horizon['paychecks']> = {
  stretches: [],
  heldCents: 0,
  spareCents: [],
  kept: [],
  tightest: null,
  finishes: [],
}

/** Everything the page shows for a choice. */
export function outcomeOf(horizon: Horizon, choice: Choice): Outcome {
  const owedCents = owedOn(horizon)
  const share = shareOut(horizon.now, choice, owedCents || Infinity)
  const planToCardsCents = shareOut(horizon.now, AS_PLANNED).toCardsCents
  const { ahead, later } = horizon
  const { stretches, heldCents, ...planned } = horizon.paychecks ?? NO_PAYCHECKS
  const changed = choice.splurgeCents > 0 || choice.order !== null || choice.toCardsCents !== null
  if (!ahead) {
    return {
      share,
      planToCardsCents,
      changed,
      owedCents,
      ahead: null,
      paidOff: new Set(),
      ...planned,
      addedBand: null,
      usualAddedBand: null,
    }
  }
  const order = choice.order ?? ahead.choice.order
  const chosen = {
    order,
    toCardsCents: share.toCardsCents,
    toGoalsCents: share.toSavingsCents,
  }
  const now = lookAhead(ahead.facts, chosen)
  const usual = ahead.usual && lookAtUsual(ahead.facts, ahead.usual.monthlyCents, chosen)
  const paidOff = paidOffBy(ahead.facts, share.toCardsCents)
  const spares = sparesAfter(stretches, paidOff)
  const { spareCents, kept } = coverShort(stretches, spares, heldCents)
  return {
    share,
    planToCardsCents,
    changed,
    owedCents,
    ahead: { order, now, planned: ahead.plan, usual },
    paidOff,
    spareCents,
    kept,
    tightest: tightestPaycheck(stretches, spareCents),
    finishes: laterFinishes(ahead.facts, share.toCardsCents, stretches, spareCents),
    addedBand: later && addedLater(later, now),
    usualAddedBand:
      later && usual
        ? addedLater({ ...later, monthlyCents: ahead.usual!.monthlyCents }, usual)
        : null,
  }
}

/** Whether today's payment to the cards is not the one the plan makes. */
export const paysDifferently = ({ share, planToCardsCents }: Outcome): boolean =>
  share.toCardsCents !== planToCardsCents

/** The list with one entry moved to a new place. */
export function movedTo<Id extends string>(order: Id[], id: Id, place: number): Id[] {
  const rest = order.filter((one) => one !== id)
  const at = Math.max(0, Math.min(rest.length, place))
  return [...rest.slice(0, at), id, ...rest.slice(at)]
}
