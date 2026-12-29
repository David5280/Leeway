// Bills that pay off a loan or a lease, and the loans Leeway knows only by
// their payment. What is left on such a loan is in no account, so net worth
// and the month the debts are gone leave it out: every screen says so with
// this one list. A lease has nothing left to owe, only an end. Pure, so the
// app asks about the same bills the server leaves out.

import type { Account } from './accounts.js'
import type { Bill } from './bills.js'

/** What the owner can say a bill pays off. */
export const FINANCINGS = ['loan', 'lease', 'neither'] as const

export type Financing = (typeof FINANCINGS)[number]

type Named = Pick<Bill, 'name' | 'matchPattern' | 'financing'>

/** Words that only a loan, or a plan paid off over time, goes by. */
const LOAN =
  /\b(loans?|mortgage|mtg|lending|heloc|installments?|affirm|klarna|afterpay|navient|nelnet|mohela|sallie)\b/i

const LEASE = /\b(lease|leasing)\b/i

/** A lender's name: a car maker's own takes loans and leases alike. */
const LENDER = /\bfinanc(?:e|ing)\b/i

/**
 * What a bill pays off: the owner's word first, then its name's. "unsure" is
 * one that may be either, for them to say; null is a bill like any other.
 */
export function financingOf({ name, matchPattern, financing }: Named): Financing | 'unsure' | null {
  if (financing) return financing
  const text = `${name} ${matchPattern ?? ''}`
  const loan = LOAN.test(text)
  const lease = LEASE.test(text)
  if (loan !== lease) return loan ? 'loan' : 'lease'
  return loan || LENDER.test(text) ? 'unsure' : null
}

/** Whether it reads like something that ends some day, whether or not Leeway knows when. */
export function paysOff(bill: Named): boolean {
  const financing = financingOf(bill)
  return financing !== null && financing !== 'neither'
}

/** A loan with no balance in Leeway, or a bill that may be one. */
export interface LoanLeftOut {
  billId: string
  name: string
  monthlyCents: number
  /** False until the owner says whether it is a loan or a lease. */
  isLoan: boolean
}

type LoanAccount = Pick<Account, 'name' | 'kind' | 'minimumPaymentCents'>

/** Words that name no lender, so two different loans can share them. */
const COMMON = new Set(
  'loan loans lease payment payments pay paid bank finance financing financial motor monthly bill the and for'.split(
    ' ',
  ),
)

const wordsOf = (name: string): string[] =>
  (name.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((word) => !COMMON.has(word))

/** How far a loan's payment may be from the bill's and still be the same one. */
const SAME_PAYMENT_CENTS = 100

/** Whether an account is the loan a bill pays: the same name, a word of it, or the same payment. */
function isThatLoan(bill: Pick<Bill, 'name' | 'monthlyCents'>, account: LoanAccount): boolean {
  if (account.name.trim().toLowerCase() === bill.name.trim().toLowerCase()) return true
  const payment = account.minimumPaymentCents
  if (payment !== null && Math.abs(payment - bill.monthlyCents) <= SAME_PAYMENT_CENTS) return true
  const words = wordsOf(account.name)
  return wordsOf(bill.name).some((word) => words.includes(word))
}

/**
 * The bills paying a loan that no account holds, or that may be one, those
 * known to be loans first. Each loan account answers for one bill.
 */
export function loansLeftOut(
  bills: (Named & Pick<Bill, 'id' | 'monthlyCents'>)[],
  accounts: LoanAccount[],
): LoanLeftOut[] {
  const held = accounts.filter((account) => account.kind === 'loan')
  return bills
    .flatMap((bill): LoanLeftOut[] => {
      const financing = financingOf(bill)
      if (financing !== 'loan' && financing !== 'unsure') return []
      const at = held.findIndex((account) => isThatLoan(bill, account))
      if (at >= 0) {
        held.splice(at, 1)
        return []
      }
      const { id: billId, name, monthlyCents } = bill
      return [{ billId, name, monthlyCents, isLoan: financing === 'loan' }]
    })
    .sort((a, b) => Number(b.isLoan) - Number(a.isLoan))
}
