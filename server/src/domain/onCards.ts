// What cards take of the cash before payday: what was charged to them since
// the last one (cardCharges.ts), and the bills still to be (billsAhead.ts). No
// balance in checking shows either yet, so both come out of safe to spend
// (cashFlow.ts), and every note about it says them in these words. Pure.

import type { IsoDate } from '../lib/dates.js'
import { shortDate } from '../lib/words.js'

export interface OnCards {
  cardChargesCents: number
  cardBillsCents: number
}

export const onCardsCents = ({ cardChargesCents, cardBillsCents }: OnCards): number =>
  cardChargesCents + cardBillsCents

/**
 * Each with its amount: "$240 you still owe on card charges since Dec 11",
 * then "$90 for bills that still go on your cards"; one at nothing is left out.
 */
export function onCardsWords(
  facts: OnCards & { cardChargesSince: IsoDate },
  money: (cents: number) => string,
  locale: string,
): string[] {
  const words: string[] = []
  if (facts.cardChargesCents > 0) {
    const since = shortDate(facts.cardChargesSince, locale)
    words.push(`${money(facts.cardChargesCents)} you still owe on card charges since ${since}`)
  }
  if (facts.cardBillsCents > 0) {
    words.push(`${money(facts.cardBillsCents)} for bills that still go on your cards`)
  }
  return words
}
