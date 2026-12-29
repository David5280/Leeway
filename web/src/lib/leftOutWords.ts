// What a figure leaves out, in a sentence: loans Leeway knows only by their
// monthly bill (server domain/billFinancing.ts), with the bills that may be one.

import type { LoanLeftOut } from '../../../server/src/domain/billFinancing'
import { listed } from '../../../server/src/lib/words'

const namesOf = (loans: LoanLeftOut[]) => listed(loans.map((one) => one.name))

/** "This leaves out what’s left on Car loan, and on Acme Finance if that is a loan."; null with nothing left out. */
export function leftOutWords(loans: LoanLeftOut[]): string | null {
  if (loans.length === 0) return null
  const known = loans.filter((one) => one.isLoan)
  const unsure = loans.filter((one) => !one.isLoan)
  const ifLoans = unsure.length > 1 ? 'if those are loans' : 'if that is a loan'
  const start = 'This leaves out what’s left on'
  if (unsure.length === 0) return `${start} ${namesOf(known)}.`
  if (known.length === 0) return `${start} ${namesOf(unsure)}, ${ifLoans}.`
  return `${start} ${namesOf(known)}, and on ${namesOf(unsure)} ${ifLoans}.`
}
