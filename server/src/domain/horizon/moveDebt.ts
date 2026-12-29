// What the cards would cost moved to a lower rate: a balance transfer with a
// fee and a rate that lasts some months, or a loan at one rate for good. The
// owner pays the same each month as their plan does (ahead.ts), so the two
// differ only in what the debt charges. One whose plan pays only minimums is
// taken to keep paying what those are now, not less as they fall. The server and the web app both work
// it out here. Pure.

import { interestOnBalance } from '../cardInterest.js'
import { MAX_MONTHS, planPayoff, stepsIn, strategyFor, type FirstMonth } from '../payoff.js'
import { amountIn } from '../retirement/freeMoney.js'
import { payDown, type AheadChoice, type AheadFacts } from './ahead.js'

export interface Offer {
  /** The yearly rate it charges, in basis points. */
  aprBps: number
  /** How many months that rate lasts; null for as long as the debt does. */
  months: number | null
  /** Charged once, on what is moved, in basis points of it. */
  feeBps: number
}

/** A balance transfer as cards often offer it, not one the owner has: 0% for 15 months, for 3%. */
export const COMMON_OFFER = { aprBps: 0, months: 15, feeBps: 300 } as const satisfies Offer

/** The debts as they are, or moved. */
export interface DebtCost {
  /** Months until it is gone; null when that is over 50 years. */
  months: number | null
  /** Everything paid above what was owed: interest, and any fee. */
  costCents: number
}

export interface MovedDebt {
  /** What there is to move, once today's payment is in. */
  movedCents: number
  stay: DebtCost
  move: DebtCost & { feeCents: number }
  /** What moving keeps, below 0 when it costs more. */
  savesCents: number
}

const BPS = 10_000

/**
 * The plan beside the same payments on the debts moved. Null when nothing is
 * left to move after today. Once an offer's rate ends, the debt charges what
 * the dearest card does now, the safe thing to expect.
 */
export function moveDebt(
  facts: AheadFacts,
  choice: AheadChoice,
  { aprBps, months, feeBps }: Offer,
): MovedDebt | null {
  const { owing, minimumsCents, budgetIn } = payDown(facts, choice)
  const movedCents = owing.reduce((sum, debt) => sum + debt.balanceCents, 0)
  if (movedCents === 0) return null
  const extraIn = (month: number) => budgetIn(month) - amountIn(facts, month, minimumsCents)
  const stay = planPayoff(owing, extraIn, strategyFor(facts.payoffOrder), facts.firstMonth)
  const laterBps = Math.max(...owing.map((debt) => debt.aprBps))
  const rateIn = (month: number) => (months === null || month <= months ? aprBps : laterBps)
  const feeCents = Math.round((movedCents * feeBps) / BPS)
  const paid = payOff(movedCents + feeCents, rateIn, budgetIn, facts.firstMonth)
  const costCents = feeCents + paid.interestCents
  return {
    movedCents,
    stay: { months: stay.months, costCents: stay.totalInterestCents },
    move: { feeCents, months: paid.months, costCents },
    savesCents: stay.totalInterestCents - costCents,
  }
}

/** One debt paid down month by month at a rate and a payment that may both change. */
function payOff(
  owedCents: number,
  rateIn: (month: number) => number,
  payIn: (month: number) => number,
  first: FirstMonth = 1,
): { months: number | null; interestCents: number } {
  let owed = owedCents
  let interestCents = 0
  for (let month = 1; month <= MAX_MONTHS; month++) {
    for (const { months, share } of stepsIn(month, first)) {
      const charge = Math.round(interestOnBalance(owed, rateIn(month)) * months)
      interestCents += charge
      owed = Math.max(0, owed + charge - Math.round(payIn(month) * share))
    }
    if (owed === 0) return { months: month, interestCents }
  }
  return { months: null, interestCents }
}
