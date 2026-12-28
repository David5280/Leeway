// Investments outside retirement beside the debt: what paying some of them to
// the debt would save, next to what the same money might earn if it stayed
// invested until the debt is gone. The longer the debt lasts, the more it
// saves, so both are worked out on the budgets, which is the plan, and again
// at the usual spending, each by the same look ahead as every other date
// (ahead.ts). Tax on a sale is not in it, so whoever shows this says so. Pure.

import { caseReturns, type Band } from '../retirement/projection.js'
import { CARDS, lookAhead, lookAtUsual, type Ahead, type AheadChoice } from './ahead.js'
import type { MonthsAhead } from './changedMonth.js'

/** Less interest saved than this is not worth a sale. */
const WORTH_A_SALE_CENTS = 5_000

/** What a sale does when the debt is paid down at one pace. */
export interface SaleAtPace {
  /** Interest it saves in all. */
  savesCents: number
  /** Months until the debt is gone without the sale, and with it. */
  months: number
  monthsPaid: number
  /** What the same money might earn, invested for as long as the debt would last. */
  grows: Band
}

/** The sale on the budgets, the pace the plan counts on. */
export interface SoldToPay extends SaleAtPace {
  /** What goes to the debt: no more than is owed once today's payment is in. */
  paidCents: number
  /** The same sale if spending stays as it usually is; null while that is not known or never clears the debt. */
  asUsual: SaleAtPace | null
}

/** What this much earns in this many months at each yearly return, before tax and inflation. */
function growthOf(cents: number, months: number, returnPercent: number): Band {
  const returns = caseReturns(returnPercent)
  const earned = (percent: number) => Math.round(cents * ((1 + percent / 100) ** (months / 12) - 1))
  return { low: earned(returns.low), mid: earned(returns.mid), high: earned(returns.high) }
}

/** Null with nothing to sell or nothing to pay. */
export function sellToPay(
  { facts, choice, usual }: MonthsAhead,
  cents: number,
  returnPercent: number,
): SoldToPay | null {
  const onBudgets = (chosen: AheadChoice) => lookAhead(facts, chosen)
  const paidCents = Math.min(cents, onBudgets(choice).owedByMonth[0]!)
  const paying = { ...choice, toCardsCents: choice.toCardsCents + paidCents }

  /** The months without the sale beside the months with it. */
  const at = (look: (chosen: AheadChoice) => Ahead | null): SaleAtPace | null => {
    const before = look(choice)
    const months = before?.doneIn[CARDS]
    if (!before || !months) return null
    const after = look(paying)!
    return {
      savesCents: before.interestCents - after.interestCents,
      months,
      monthsPaid: after.doneIn[CARDS]!,
      grows: growthOf(paidCents, months, returnPercent),
    }
  }

  const planned = paidCents > 0 ? at(onBudgets) : null
  const asUsual = usual && at((chosen) => lookAtUsual(facts, usual.monthlyCents, chosen))
  return planned && { paidCents, ...planned, asUsual }
}

/** Whether a sale is worth raising: on the budgets it saves enough, and more than the money might earn in good years. */
export const worthSelling = ({ savesCents, grows }: SoldToPay): boolean =>
  savesCents >= WORTH_A_SALE_CENTS && savesCents > grows.high
