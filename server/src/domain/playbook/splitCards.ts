// How the paycheck split (split.ts) pays each card and loan beyond its
// minimum, by the owner's card plan (settings.savingsPlan.cardPlan):
//   - fastest (the default): while the starter cushion is short, what is left
//     goes half to it and half to debt (more to it when debt needs less), so
//     a surprise bill doesn't land on a card; once it is full, every dollar
//     goes to debt. Debt is paid highest
//     rate first (the avalanche), since each dollar there saves the most interest;
//   - statement: each card's statement balance first, highest rate first, so
//     no interest is charged on it; then as fastest does;
//   - minimums: only the minimums, and the rest goes to saving.
// Debts below LOW_RATE_BPS are left to their minimums, since saving or
// investing earns about as much. Every card owed shows, $0 when nothing is due.

import { LOW_RATE_BPS, type SplitDebt, type SplitFacts, type SplitLine } from './split.js'
import { line, type Purse } from './splitLine.js'

/** Extra given to each card or loan beyond its minimum, by account id. */
export type CardExtras = Map<string, { statementCents: number; extraCents: number }>

/** Highest rate first; an unknown rate last; ties go to the smaller balance, cleared sooner. */
export function byRate(a: SplitDebt, b: SplitDebt): number {
  return (b.aprBps ?? -1) - (a.aprBps ?? -1) || a.paydownCents - b.paydownCents
}

/** Debts worth paying down early, highest rate first. */
export function avalancheOrder(debts: SplitDebt[]): SplitDebt[] {
  return debts
    .filter((debt) => debt.aprBps !== null && debt.aprBps >= LOW_RATE_BPS && debt.paydownCents > 0)
    .sort(byRate)
}

/** A rate in basis points as words: 2499 is "24.99%". */
export const rateWords = (bps: number) => `${(bps / 100).toFixed(2).replace(/\.?0+$/, '')}%`

/** About how much interest a month paying `cents` off a debt at that rate saves. */
export const monthlyInterest = (cents: number, aprBps: number | null) =>
  Math.round((cents * (aprBps ?? 0)) / 10_000 / 12)

/**
 * What the cards and the starter cushion take from what is left after the
 * musts, fun money and set-asides, by the card plan; see the top of this file.
 * Returns the extras and what the cushion took.
 */
export function payCards(
  facts: Pick<SplitFacts, 'cardPlan' | 'debts'>,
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
    for (const debt of [...facts.debts].sort(byRate)) {
      extraOf(debt).statementCents = purse.take(debt.statementCents - debt.minimumDueCents)
    }
  }
  const ranked = avalancheOrder(facts.debts)
  const stillOwed = (debt: SplitDebt) =>
    debt.paydownCents - debt.minimumDueCents - extraOf(debt).statementCents
  const debtNeed = ranked.reduce((sum, debt) => sum + Math.max(0, stillOwed(debt)), 0)
  // Half of what is left (rounded down) while the cushion is short, or more
  // when the cards need less than half.
  const share = Math.max(Math.floor(purse.left / 2), purse.left - debtNeed)
  const cushionCents = purse.take(Math.min(cushionNeedCents, share))
  for (const debt of ranked) extraOf(debt).extraCents = purse.take(stillOwed(debt))
  return { extras, cushionCents }
}

/** Why a card or loan gets what it gets, in one line. */
export function debtReason(
  debt: SplitDebt,
  statementCents: number,
  extraCents: number,
  rank: number,
): string {
  const minimumDue = debt.minimumDueCents > 0
  const minimum = minimumDue ? "The minimum due before payday, so there's no late fee. " : ''
  if (extraCents > 0) {
    const rate = rateWords(debt.aprBps!)
    const why =
      rank === 0
        ? `Your highest rate, at ${rate}, so each extra dollar here saves the most interest.`
        : `Your next highest rate, at ${rate}, once the costlier debt is covered.`
    return `${minimum}${why}`
  }
  if (statementCents > 0)
    return `${minimum}Pays off the statement balance, so no interest is charged on it.`
  if (minimumDue) return minimum.trim()
  if (debt.minimumCents > 0) return 'Its minimum comes due after your next payday.'
  return 'Nothing needed this paycheck.'
}

/** One line per card or loan owed, highest rate first, each with its minimum and any extra. */
export function debtLines(debts: SplitDebt[], extras: CardExtras): SplitLine[] {
  const ranked = avalancheOrder(debts).map((debt) => debt.accountId)
  return [...debts].sort(byRate).flatMap((debt) => {
    const { statementCents = 0, extraCents = 0 } = extras.get(debt.accountId) ?? {}
    const amountCents = debt.minimumDueCents + statementCents + extraCents
    const owed = debt.minimumCents + debt.paydownCents + debt.statementCents
    if (amountCents === 0 && owed === 0) return []
    return [
      line({
        kind: 'debt',
        label: debt.name,
        amountCents,
        reason: debtReason(debt, statementCents, extraCents, ranked.indexOf(debt.accountId)),
        accountId: debt.accountId,
        dueDate: debt.dueDate,
        minimumCents: debt.minimumDueCents,
        interestSavedCents: monthlyInterest(statementCents + extraCents, debt.aprBps),
      }),
    ]
  })
}
