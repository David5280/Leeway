// How the cards moved over the last paychecks, as steps from what was owed
// when the first one landed to what is owed now: up by what went on them in
// each, then down by what was paid (get_card_direction). Pure.

import type { CardDirection } from '../../pages/plan/cards/directionText'

/** An amount as a bar floating from the level before it to the one after. */
interface Move {
  cents: number
  fromCents: number
  toCents: number
}

export interface FlowStep {
  /** The payday it starts on. */
  start: string
  putOn: Move
  /** What was paid, as a change in what is owed: below 0. */
  paid: Move
}

const moveFrom = (fromCents: number, cents: number): Move => ({
  ...{ cents, fromCents },
  toCents: fromCents + cents,
})

/** Each paycheck in turn; the one running now joins once something has moved in it. */
export function flowSteps({ startedCents, periods }: CardDirection): FlowStep[] {
  let owedCents = startedCents
  return periods
    .filter((one) => !one.current || one.chargedCents !== 0 || one.paidCents !== 0)
    .map(({ start, chargedCents, paidCents }) => {
      const putOn = moveFrom(owedCents, chargedCents)
      const paid = moveFrom(putOn.toCents, 0 - paidCents)
      owedCents = paid.toCents
      return { start, putOn, paid }
    })
}

/** The least and the most that was owed along the way. */
export function flowRange(steps: FlowStep[]): { least: number; most: number } {
  const levels = steps.flatMap(({ putOn, paid }) => [putOn.fromCents, putOn.toCents, paid.toCents])
  return { least: Math.min(...levels), most: Math.max(...levels) }
}
