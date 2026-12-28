// Investments outside retirement beside the debt: what paying some of them to
// the debt would save for certain, next to what the same money might earn if
// it stayed invested until the debt is gone. At the owner's usual pace, by the
// same look ahead as every other date (changedMonth.ts). Tax on a sale is not
// in it, so whoever shows this says so. Pure.

import { caseReturns, type Band } from '../retirement/projection.js'
import { CARDS } from './ahead.js'
import { monthsWith, type MonthsAhead } from './changedMonth.js'

/** Less interest saved than this is not worth a sale. */
const WORTH_A_SALE_CENTS = 5_000

export interface SoldToPay {
  /** What goes to the debt: no more than is owed once today's payment is in. */
  paidCents: number
  /** Interest it saves in all. */
  savesCents: number
  /** Months until the debt is gone as things are, and with it paid. */
  months: number
  monthsPaid: number
  /** What the same money might earn, invested for those same months. */
  grows: Band
}

/** What this much earns in this many months at each yearly return, before tax and inflation. */
function growthOf(cents: number, months: number, returnPercent: number): Band {
  const returns = caseReturns(returnPercent)
  const earned = (percent: number) => Math.round(cents * ((1 + percent / 100) ** (months / 12) - 1))
  return { low: earned(returns.low), mid: earned(returns.mid), high: earned(returns.high) }
}

/** Null with nothing to pay, or while the debt has no end to compare by. */
export function sellToPay(
  ahead: MonthsAhead,
  cents: number,
  returnPercent: number,
): SoldToPay | null {
  const before = monthsWith(ahead, 0)
  const months = before?.doneIn[CARDS]
  if (!before || !months) return null
  const paidCents = Math.min(cents, before.owedByMonth[0]!)
  if (paidCents <= 0) return null
  const toCardsCents = ahead.choice.toCardsCents + paidCents
  const after = monthsWith({ ...ahead, choice: { ...ahead.choice, toCardsCents } }, 0)!
  return {
    paidCents,
    savesCents: before.interestCents - after.interestCents,
    months,
    monthsPaid: after.doneIn[CARDS]!,
    grows: growthOf(paidCents, months, returnPercent),
  }
}

/** Whether a sale is worth raising: it saves enough, and more than the money might earn in good years. */
export const worthSelling = ({ savesCents, grows }: SoldToPay): boolean =>
  savesCents >= WORTH_A_SALE_CENTS && savesCents > grows.high
