// The cards and loans the paycheck split (split.ts) pays: what each owes that
// is worth paying down early, and the minimum due within the pay period.
//
// Card spending comes out of everyday spending, so a card's line must never
// count those charges again. What is worth paying down is the debt carried
// from the latest statement, not the new charges since:
//   - a card the bank says charged interest (or one whose interest is not
//     known) carries what is left of its statement once payments since are
//     taken off, and its minimum is owed on top of new charges;
//   - a card the bank says charged no interest carries nothing worth paying
//     early (paid in full each month, or a 0% promotion), so it only keeps
//     its minimum, the least that has to reach it, until a payment covers it.
//     Unless a 0% rate is why, its statement starts charging once it is left
//     unpaid past its due date (startsCharging);
//   - without a statement (a loan, or a card the bank sends no details for)
//     the whole balance is the debt.
// What is on a 0% payment plan and not asked for yet (paymentPlans/plan.ts) is
// in none of these: no rate applies to it, and the minimum asks for its part.
// What is left of the statement balance is kept too, for an owner who pays
// each statement in full (splitCards.ts), and each card's minimum and due
// date whenever one is owed, so the plan shows every card, due or not.
// A loan's payment is usually a tracked bill or counted spending already, so
// only cards have a minimum here, as on the cash flow (liabilities/cardDue.ts).
// What each costs a month in interest is its whole balance at its rate, the
// one card interest figure (cardInterest.ts), so every screen says the same.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { listAccounts, type Account } from '../accounts.js'
import { interestOnBalance } from '../cardInterest.js'
import { listDebts } from '../debts.js'
import { paidSinceStatements } from '../liabilities/cardDue.js'
import type { BankRate } from '../liabilities/details.js'
import { bankPaidSinceStatement, statementLeft } from '../liabilities/statement.js'
import { balanceBesidePlans, laterOnPlans } from '../paymentPlans/plan.js'
import type { SplitDebt } from './split.js'

type DebtTerms = Pick<
  SplitDebt,
  | 'paydownCents'
  | 'statementCents'
  | 'startsCharging'
  | 'minimumCents'
  | 'minimumDueCents'
  | 'dueDate'
>

type MinimumTerms = Pick<SplitDebt, 'minimumCents' | 'minimumDueCents' | 'dueDate'>

const NO_MINIMUM: MinimumTerms = { minimumCents: 0, minimumDueCents: 0, dueDate: null }

/**
 * What is left of a card's minimum and when it is due, and how much of it is
 * due within the pay period (from the latest payday up to, not including,
 * the next, the way the plan's bills count), or now once the bank calls the
 * card overdue, since a missed payment is owed now. Payments since the
 * statement count toward it, as on the cash flow. The owner's own minimum
 * stands in for the bank's.
 */
export function minimumDue(
  account: Pick<Account, 'bankDetails' | 'minimumPaymentCents'>,
  paidCents: number,
  start: IsoDate,
  payday: IsoDate,
): MinimumTerms {
  const details = account.bankDetails
  const dueDate = details?.kind === 'credit' ? details.nextPaymentDueDate : null
  const left = Math.max(0, (account.minimumPaymentCents ?? 0) - paidCents)
  if (!dueDate || left === 0) return NO_MINIMUM
  const inPeriod = dueDate >= start && dueDate < payday
  const dueNow = inPeriod || details?.isOverdue === true
  return { minimumCents: left, minimumDueCents: dueNow ? left : 0, dueDate }
}

const isZeroRate = (rate: BankRate) => rate.aprPercent === 0 && rate.balanceCents !== 0

/**
 * Whether some of a card's balance sits at a 0% rate, as a promotion's does,
 * that no payment plan the owner entered explains.
 */
export const hasUnknownOffer = (card: Pick<Account, 'bankDetails' | 'paymentPlans'>): boolean =>
  (card.bankDetails?.rates ?? []).some(isZeroRate) && laterOnPlans(card) === 0

/** What a card or loan carries and owes this pay period; see the top of this file. */
export function debtTerms(
  account: Pick<Account, 'balanceCents' | 'bankDetails' | 'minimumPaymentCents' | 'paymentPlans'>,
  paidSinceStatementCents: number,
  start: IsoDate,
  payday: IsoDate,
): DebtTerms {
  const balance = balanceBesidePlans(account)
  const details = account.bankDetails
  if (balance === 0 || !details) return { paydownCents: balance, statementCents: 0, ...NO_MINIMUM }
  // Paid toward the latest statement, by this app's count or the bank's.
  const paid = Math.max(paidSinceStatementCents, bankPaidSinceStatement(details))
  const minimum = minimumDue(account, paid, start, payday)
  const left = statementLeft(account, paid)
  if (left === null) return { paydownCents: balance, statementCents: 0, ...minimum }
  // What is left of the statement: paid by its due date, a card charges no interest.
  const statementCents = Math.min(balance, left)
  if (details.interestChargedCents === 0) {
    const startsCharging = statementCents > 0 && !hasUnknownOffer(account)
    return { paydownCents: 0, statementCents, startsCharging, ...minimum }
  }
  return { paydownCents: statementCents, statementCents, ...minimum }
}

/**
 * Every counted card and loan owed, with its rate when known (listDebts owns
 * which count), and what it costs a month in interest: its whole balance at
 * that rate, as the card interest figure counts it, unless the bank says it
 * charges none (nothing worth paying down early).
 */
export async function splitDebts(
  db: Db,
  start: IsoDate,
  payday: IsoDate,
  today: IsoDate,
): Promise<SplitDebt[]> {
  const { debts, needsDetails } = await listDebts(db)
  const rates = new Map(debts.map((debt) => [debt.id, debt.aprBps]))
  const owed = new Set([...debts.map((debt) => debt.id), ...needsDetails.map((gap) => gap.id)])
  const accounts = (await listAccounts(db, false)).filter((account) => owed.has(account.id))
  const paid = await paidSinceStatements(db, accounts, today)
  return accounts.map((account) => {
    const aprBps = rates.get(account.id) ?? null
    const terms = debtTerms(account, paid.get(account.id) ?? 0, start, payday)
    const laterCents = laterOnPlans(account)
    const interestCents =
      terms.paydownCents > 0 ? interestOnBalance(balanceBesidePlans(account), aprBps) : 0
    const statementDate = account.bankDetails?.lastStatementDate ?? null
    const { id: accountId, name } = account
    const onPlans = laterCents > 0 && { laterCents }
    return { accountId, name, aprBps, interestCents, statementDate, ...terms, ...onPlans }
  })
}
