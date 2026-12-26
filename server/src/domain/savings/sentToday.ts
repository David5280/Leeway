// What is still to go to the cards and the starter cushion from the money that
// is here now, under each card plan. The owner's own plan sends what Home's
// moves say (horizon/moves.ts), so the months ahead start from the same place
// on every screen. The others send that much more or less than it, as their
// split of the same paycheck does. Pure.

import type { Shared } from '../horizon/share.js'
import type { PaycheckSplit, SplitKind } from '../playbook/split.js'
import { CARD_PLANS, type CardPlan } from './planSettings.js'

export interface SentToday {
  toCardsCents: number
  toCushionCents: number
}

export type CardPlanSplits = Record<CardPlan, PaycheckSplit>

const lineCents = (split: Pick<PaycheckSplit, 'lines'>, kind: SplitKind) =>
  split.lines.filter((line) => line.kind === kind).reduce((sum, line) => sum + line.amountCents, 0)

export function sentToday(
  own: { cardPlan: CardPlan; share: Pick<Shared, 'toCardsCents' | 'toSavingsCents'> },
  splits: CardPlanSplits,
  cushionShortCents: number,
): Record<CardPlan, SentToday> {
  const { toCardsCents, toSavingsCents } = own.share
  const mine = splits[own.cardPlan]
  const underPlan = (cardPlan: CardPlan): SentToday => {
    const than = (kind: SplitKind) => lineCents(splits[cardPlan], kind) - lineCents(mine, kind)
    // Savings go to the cushion first, as far as it is short.
    const toCushionCents = toSavingsCents + than('emergency_fund')
    return {
      toCardsCents: Math.max(0, toCardsCents + than('debt')),
      toCushionCents: Math.min(cushionShortCents, Math.max(0, toCushionCents)),
    }
  }
  return Object.fromEntries(
    CARD_PLANS.map((cardPlan) => [cardPlan, underPlan(cardPlan)]),
  ) as Record<CardPlan, SentToday>
}
