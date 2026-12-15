// How a shortfall before payday is drawn. The path of checking to payday,
// its lowest point and the below zero warning come from the server
// (get_cash_flow's path, lowest and belowZero, server/src/domain/cashPath.ts),
// so every screen draws the same line.

import type { CashFlow } from '../api/client'

/** One point of checking on its way to payday (get_cash_flow's path). */
export type CashPoint = CashFlow['path'][number]

/**
 * How a shortfall before payday is drawn: red when checking is below zero
 * already or the payday is read for sure, amber against a payday that is
 * only a guess, where the paycheck may land in time. The card's answer, its
 * math and the below zero warning all share it, so they never disagree.
 */
export function shortTone(flow: Pick<CashFlow, 'paydayEstimate' | 'belowZero'>) {
  return flow.belowZero?.now || !flow.paydayEstimate ? 'problem' : 'warn'
}
