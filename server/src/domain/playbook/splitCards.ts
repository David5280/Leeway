// How the paycheck split (split.ts) pays each card and loan beyond its
// minimum, by the owner's money plan (savings/planSettings.ts):
//   - card plan fastest (the default): while the starter cushion is short,
//     the owner's share of what is left goes to it (half by default) and the
//     rest to debt (more to the cushion when debt needs less), so a surprise
//     bill doesn't land on a card; once it is full, every dollar goes to debt;
//   - statement: each card's statement balance first, so no interest is
//     charged on it: every statement the money clears whole, then what is
//     left toward the others (a statement paid only in part still charges
//     interest, so clearing one whole saves more); then as fastest does;
//   - minimums: only the minimums, and the rest goes to saving.
// Extra goes to debts in the payoff order: highest rate first (the avalanche,
// least interest) or smallest balance first (the snowball, quickest wins).
// Debts below LOW_RATE_BPS are left to their minimums, since saving or
// investing earns about as much. Every card owed shows, $0 when nothing is due.

import { interestOnBalance } from '../cardInterest.js'
import type { PayoffOrder } from '../savings/planSettings.js'
import { LOW_RATE_BPS, type SplitDebt, type SplitFacts, type SplitLine } from './split.js'
import { line, type Purse } from './splitLine.js'

/** Extra given to each card or loan beyond its minimum, by account id. */
export type CardExtras = Map<string, { statementCents: number; extraCents: number }>

/** Highest rate first; an unknown rate last; ties go to the smaller balance, cleared sooner. */
export function byRate(a: SplitDebt, b: SplitDebt): number {
  return (b.aprBps ?? -1) - (a.aprBps ?? -1) || a.paydownCents - b.paydownCents
}

/** Smallest balance to pay down first; ties go to the higher rate. */
export function byBalance(a: SplitDebt, b: SplitDebt): number {
  return a.paydownCents - b.paydownCents || byRate(a, b)
}

/** Every debt in the payoff order. */
export const inOrder = (debts: SplitDebt[], order: PayoffOrder): SplitDebt[] =>
  [...debts].sort(order === 'rate' ? byRate : byBalance)

/** Debts worth paying down early, in the payoff order. */
export function payoffOrder(debts: SplitDebt[], order: PayoffOrder): SplitDebt[] {
  const worthIt = debts.filter(
    (debt) => debt.aprBps !== null && debt.aprBps >= LOW_RATE_BPS && debt.paydownCents > 0,
  )
  return inOrder(worthIt, order)
}

/** A rate in basis points as words: 2499 is "24.99%". */
export const rateWords = (bps: number) => `${(bps / 100).toFixed(2).replace(/\.?0+$/, '')}%`

/**
 * What the cards and the starter cushion take from what is left after the
 * musts, fun money and set-asides, by the card plan; see the top of this file.
 * Returns the extras and what the cushion took.
 */
export function payCards(
  facts: Pick<SplitFacts, 'cardPlan' | 'payoffOrder' | 'cushionSharePercent' | 'debts'>,
  purse: Purse,
  cushionNeedCents: number,
): { extras: CardExtras; cushionCents: number } {
  const extras: CardExtras = new Map()
  const extraOf = (debt: SplitDebt) => {
    const found = extras.get(debt.accountId) ?? { statementCents: 0, extraCents: 0 }
    extras.set(debt.accountId, found)
    return found
  }
  if (facts.cardPlan === 'minimums') return { extras, cushionCents: purse.take(cushionNeedCents) }
  if (facts.cardPlan === 'statement') {
    const ordered = inOrder(facts.debts, facts.payoffOrder)
    const need = (debt: SplitDebt) => debt.statementCents - debt.minimumDueCents
    // The whole statements first, in the payoff order; then the rest of the others.
    for (const debt of ordered) {
      if (need(debt) <= purse.left) extraOf(debt).statementCents = purse.take(need(debt))
    }
    for (const debt of ordered) {
      extraOf(debt).statementCents += purse.take(need(debt) - extraOf(debt).statementCents)
    }
  }
  const ranked = payoffOrder(facts.debts, facts.payoffOrder)
  const stillOwed = (debt: SplitDebt) =>
    debt.paydownCents - debt.minimumDueCents - extraOf(debt).statementCents
  const debtNeed = ranked.reduce((sum, debt) => sum + Math.max(0, stillOwed(debt)), 0)
  // The owner's share of what is left (rounded down) while the cushion is
  // short, or more when the cards need less than the rest.
  const share = Math.max(
    Math.floor((purse.left * facts.cushionSharePercent) / 100),
    purse.left - debtNeed,
  )
  const cushionCents = purse.take(Math.min(cushionNeedCents, share))
  for (const debt of ranked) extraOf(debt).extraCents = purse.take(stillOwed(debt))
  return { extras, cushionCents }
}

/** Why extra goes to this debt, by its place in the payoff order. */
function extraReason(debt: SplitDebt, rank: number, order: PayoffOrder): string {
  if (order === 'balance') {
    return rank === 0
      ? 'Your smallest balance, so it is cleared soonest.'
      : 'Your next smallest balance, once the smaller one is cleared.'
  }
  const rate = rateWords(debt.aprBps!)
  return rank === 0
    ? `Your highest rate, at ${rate}, so each extra dollar here saves the most interest.`
    : `Your next highest rate, at ${rate}, once the costlier debt is covered.`
}

/** What a statement payment does: clears it, or only part of it when the money runs short. */
function statementReason(debt: SplitDebt, statementCents: number): string {
  const cleared = debt.minimumDueCents + statementCents >= debt.statementCents
  return cleared
    ? 'Pays off the statement balance, so no interest is charged on it.'
    : "All that's left for the statement balance. What stays unpaid is charged interest."
}

/** Why a card or loan gets what it gets, in one line. */
export function debtReason(
  debt: SplitDebt,
  statementCents: number,
  extraCents: number,
  rank: number,
  order: PayoffOrder,
): string {
  const minimumDue = debt.minimumDueCents > 0
  const minimum = minimumDue ? "The minimum due before payday, so there's no late fee. " : ''
  if (extraCents > 0) return `${minimum}${extraReason(debt, rank, order)}`
  if (statementCents > 0) return `${minimum}${statementReason(debt, statementCents)}`
  if (minimumDue) return minimum.trim()
  if (debt.minimumCents > 0) return 'Its minimum comes due after your next payday.'
  return 'Nothing needed this paycheck.'
}

/** One line per card or loan owed, in the payoff order, each with its minimum and any extra. */
export function debtLines(debts: SplitDebt[], extras: CardExtras, order: PayoffOrder): SplitLine[] {
  const ranked = payoffOrder(debts, order).map((debt) => debt.accountId)
  return inOrder(debts, order).flatMap((debt) => {
    const { statementCents = 0, extraCents = 0 } = extras.get(debt.accountId) ?? {}
    const amountCents = debt.minimumDueCents + statementCents + extraCents
    const owed = debt.minimumCents + debt.paydownCents + debt.statementCents
    if (amountCents === 0 && owed === 0) return []
    return [
      line({
        kind: 'debt',
        label: debt.name,
        amountCents,
        reason: debtReason(debt, statementCents, extraCents, ranked.indexOf(debt.accountId), order),
        accountId: debt.accountId,
        dueDate: debt.dueDate,
        minimumCents: debt.minimumDueCents,
        interestSavedCents: interestOnBalance(statementCents + extraCents, debt.aprBps),
        interestCents: debt.interestCents,
      }),
    ]
  })
}
