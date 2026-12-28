// How the paycheck split (split.ts) pays each card and loan beyond its
// minimum, by the owner's money plan (savings/planSettings.ts):
//   - card plan split (the default): while the starter cushion is short,
//     the owner's share of what is left goes to it (half by default) and the
//     rest to debt (more to the cushion when debt needs less), so a surprise
//     bill doesn't land on a card; once it is full, every dollar goes to debt;
//   - statement: each card's statement balance first, so no interest is
//     charged on it: every statement the money clears whole, then what is
//     left toward the others (a statement paid only in part still charges
//     interest, so clearing one whole saves more); then as split does;
//   - minimums: only the minimums, and the rest goes to saving.
// Whatever the plan but minimums, a statement still free of interest is paid
// whole first when there is enough: left unpaid, it starts charging at a rate
// no saving earns back. When there is too little, it is about to be debt like
// any other, so it takes its turn in the payoff order.
// Extra goes to debts in the payoff order: highest rate first (the avalanche,
// least interest) or smallest balance first (the snowball, quickest wins).
// Debts below LOW_RATE_BPS are left to their minimums, since saving or
// investing earns about as much. Every card owed shows, $0 when nothing is due.

import { interestOnBalance } from '../cardInterest.js'
import type { CardPlan, PayoffOrder, PlanChoice } from '../savings/planSettings.js'
import { LOW_RATE_BPS, type SplitDebt, type SplitFacts, type SplitLine } from './split.js'
import { line, type Purse } from './splitLine.js'

/** The owner's choices that decide which card gets what. */
export type CardChoice = Pick<PlanChoice, 'cardPlan' | 'payoffOrder'>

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
 * `savedCents` already went to saving beyond the set-asides. Returns the extras
 * and what the cushion took.
 */
export function payCards(
  facts: Pick<SplitFacts, 'cardPlan' | 'payoffOrder' | 'cushionSharePercent' | 'debts'>,
  purse: Purse,
  cushionNeedCents: number,
  savedCents = 0,
): { extras: CardExtras; cushionCents: number } {
  const extras: CardExtras = new Map()
  const extraOf = (debt: SplitDebt) => {
    const found = extras.get(debt.accountId) ?? { statementCents: 0, extraCents: 0 }
    extras.set(debt.accountId, found)
    return found
  }
  if (facts.cardPlan === 'minimums') return { extras, cushionCents: purse.take(cushionNeedCents) }
  const ordered = inOrder(facts.debts, facts.payoffOrder)
  // A minimum can ask for more than the statement needs to cost no interest.
  const need = (debt: SplitDebt) => Math.max(0, debt.statementCents - debt.minimumDueCents)
  // Whole statements first, in the payoff order: every one, or those still free of interest.
  const whole =
    facts.cardPlan === 'statement' ? ordered : ordered.filter((debt) => debt.startsCharging)
  for (const debt of whole) {
    if (need(debt) <= purse.left) extraOf(debt).statementCents = purse.take(need(debt))
  }
  if (facts.cardPlan === 'statement') {
    for (const debt of ordered) {
      extraOf(debt).statementCents += purse.take(need(debt) - extraOf(debt).statementCents)
    }
  }
  // A statement that could not be paid whole is carried from its due date on.
  const carried = facts.debts.map((debt) =>
    debt.startsCharging && extraOf(debt).statementCents < need(debt)
      ? { ...debt, paydownCents: debt.statementCents }
      : debt,
  )
  const ranked = payoffOrder(carried, facts.payoffOrder)
  const stillOwed = (debt: SplitDebt) =>
    debt.paydownCents - debt.minimumDueCents - extraOf(debt).statementCents
  const debtNeed = ranked.reduce((sum, debt) => sum + Math.max(0, stillOwed(debt)), 0)
  // The owner's share of what is left (rounded down) while the cushion is
  // short, or more when the cards need less than the rest. What already went to
  // either side is part of what is shared, so a plan made again shares it alike.
  const sentCents =
    facts.cardPlan === 'split' ? ranked.reduce((sum, debt) => sum + (debt.sentCents ?? 0), 0) : 0
  const shared = purse.left + sentCents + savedCents
  const share = Math.max(
    Math.floor((shared * facts.cushionSharePercent) / 100) - savedCents,
    purse.left - debtNeed,
    0,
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
    ? `Your highest rate, ${rate}, so extra saves the most here.`
    : `Your next highest rate, ${rate}.`
}

/** What leaving part of a statement unpaid costs: its rate, and the card's days free of interest on anything new. */
const UNPAID_COSTS = 'What stays unpaid is charged interest, and so is each new purchase.'

/** Said of a payment that leaves part of a statement unpaid. */
export const PART_OF_STATEMENT = `Part of the statement. ${UNPAID_COSTS}`

/** Said of a payment that clears one. */
export const CLEARS_STATEMENT = 'Pays off the statement, so it costs no interest.'

/** The same with a purchase on a 0% payment plan on it. */
export const CLEARS_ALL_BUT_PLANS = 'Pays all but your 0% plan, so it costs no interest.'

/** Said of a card paid all it gets from this paycheck before the plan was made. */
export const ALREADY_PAID = 'You already paid this from this paycheck.'

/** What a statement payment does: clears it, or only part of it when the money runs short. */
function statementReason(debt: SplitDebt, amountCents: number, cardPlan: CardPlan): string {
  if (amountCents >= debt.statementCents) {
    return debt.laterCents ? CLEARS_ALL_BUT_PLANS : CLEARS_STATEMENT
  }
  return cardPlan === 'statement' ? `All that's left goes here. ${UNPAID_COSTS}` : PART_OF_STATEMENT
}

/** Why a card or loan gets nothing, by what it owes and what the plan pays early. */
function nothingReason(debt: SplitDebt, { cardPlan }: CardChoice): string {
  const { aprBps, paydownCents, statementCents, startsCharging } = debt
  if (cardPlan === 'minimums') return 'Nothing is due on it before your next payday.'
  const worthPaying = paydownCents > 0 && aprBps !== null && aprBps >= LOW_RATE_BPS
  if (worthPaying || startsCharging || (cardPlan === 'statement' && statementCents > 0)) {
    return 'Nothing is left for it this paycheck.'
  }
  if (paydownCents === 0) return 'It charges no interest now, so nothing extra is needed.'
  return aprBps === null
    ? 'Add its interest rate, and it can get extra too.'
    : 'Its rate is low, so extra does more elsewhere.'
}

/** Whether anything is due on a card or loan, or worth paying down early. */
const owesNow = (debt: SplitDebt): boolean =>
  debt.minimumCents + debt.paydownCents + debt.statementCents > 0

/** Why a card or loan has no line in the split: it owed nothing yet, whatever has come due since. */
export const unplannedReason = (debt: SplitDebt): string =>
  owesNow(debt)
    ? 'Nothing was due on it when this paycheck was planned. Your next plan counts it.'
    : 'Its last statement is paid. New charges come due on the next one.'

/**
 * Why a card or loan gets this amount, in one line: the one place the rules of
 * payCards are put in words. `rank` is its place in the payoff order.
 */
export function debtReason(
  debt: SplitDebt,
  amountCents: number,
  choice: CardChoice,
  rank: number,
): string {
  if (amountCents === 0) return nothingReason(debt, choice)
  // What is still to pay is what needs a reason, if anything is.
  const toPayCents = amountCents - (debt.sentCents ?? 0)
  if (toPayCents <= 0) return ALREADY_PAID
  // The line's own minimum and extra (minimumCents) say the minimum is in it.
  if (toPayCents > debt.minimumDueCents) {
    return debt.startsCharging || (choice.cardPlan === 'statement' && debt.statementCents > 0)
      ? statementReason(debt, toPayCents, choice.cardPlan)
      : extraReason(debt, rank, choice.payoffOrder)
  }
  return "The minimum due before payday, so there's no late fee."
}

/** One line per card or loan owed, in the payoff order, each with what was already sent, its minimum and any extra. */
export function debtLines(debts: SplitDebt[], extras: CardExtras, choice: CardChoice): SplitLine[] {
  const ranked = payoffOrder(debts, choice.payoffOrder)
  return inOrder(debts, choice.payoffOrder).flatMap((debt) => {
    const { statementCents = 0, extraCents = 0 } = extras.get(debt.accountId) ?? {}
    const { sentCents = 0 } = debt
    const amountCents = sentCents + debt.minimumDueCents + statementCents + extraCents
    if (amountCents === 0 && !owesNow(debt)) return []
    return [
      line({
        kind: 'debt',
        label: debt.name,
        amountCents,
        reason: debtReason(debt, amountCents, choice, ranked.indexOf(debt)),
        accountId: debt.accountId,
        dueDate: debt.dueDate,
        minimumCents: debt.minimumDueCents,
        interestSavedCents: interestOnBalance(sentCents + statementCents + extraCents, debt.aprBps),
        interestCents: debt.interestCents,
      }),
    ]
  })
}
