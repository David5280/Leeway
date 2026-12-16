// Reading the form for something owned or owed back into what to save, and
// the loans a home or car can be tied to. Pure, so every rule is tested
// alone. The rules themselves are the server's (domain/ownedRules.ts), so the
// form refuses only what the server would.

import {
  amountProblem,
  carriesLoan,
  isLoan,
  MAX_AMOUNT_CENTS,
} from '../../../../../server/src/domain/ownedRules'
import type { Account } from '../../../api/client'
import { isUnreadableRate, MAX_RATE_PERCENT, parseMoney, readRate } from '../../../lib/format'
import { isOwedKind, type OwnedItem, type OwnedText } from './ownedText'

/** What the form holds, read: a loan's terms, or a home or car's loan, only where they apply. */
export interface OwnedFields {
  name: string
  amountCents: number
  aprPercent?: number | null
  monthlyPaymentCents?: number | null
  loanId?: string | null
  /** For a home or car: the owner's share, in percent. */
  ownedPercent?: number
}

/** What an edit sends: the same, but the amount and the loan only when they changed. */
export type OwnedEdit = Omit<OwnedFields, 'amountCents'> & { amountCents?: number }

/** A value read from the form, or the sentence that says what to fix. */
type Read<T> = { ok: true; value: T } | { ok: false; error: string }

export type OwnedRead = Read<OwnedFields>

type Terms = Pick<OwnedFields, 'aprPercent' | 'monthlyPaymentCents'>

const TOO_MUCH = 'Use $1,000,000,000 or less.'

const refuse = (error: string): { ok: false; error: string } => ({ ok: false, error })

/** A loan or card's rate and payment, or why they can't be read. */
function readTerms(text: OwnedText): Read<Terms> {
  // A blank field clears its term; one typed that can't be read must not.
  if (isUnreadableRate(text.rate)) return refuse('Enter the rate as a number, like 6.5.')
  const aprPercent = readRate(text.rate)
  if (aprPercent !== null && aprPercent > MAX_RATE_PERCENT) {
    return refuse(`Use a rate of ${MAX_RATE_PERCENT}% or less.`)
  }
  const monthlyPaymentCents = parseMoney(text.payment)
  if (monthlyPaymentCents === null && text.payment.trim() !== '') {
    return refuse('Enter the monthly payment as an amount, like 350.')
  }
  if (monthlyPaymentCents !== null && monthlyPaymentCents < 0) {
    return refuse("A monthly payment can't be below zero.")
  }
  if (monthlyPaymentCents !== null && monthlyPaymentCents > MAX_AMOUNT_CENTS) {
    return refuse(TOO_MUCH)
  }
  return { ok: true, value: { aprPercent, monthlyPaymentCents } }
}

/** The amount typed, or the sentence that says why a thing of `kind` can't hold it. */
function readAmount(typed: string, kind: OwnedItem['kind']): Read<number> {
  const amountCents = parseMoney(typed)
  if (amountCents === null) return refuse('Enter an amount, like 450,000.')
  if (Math.abs(amountCents) > MAX_AMOUNT_CENTS) return refuse(TOO_MUCH)
  const problem = amountProblem(kind, amountCents)
  return problem ? refuse(problem) : { ok: true, value: amountCents }
}

/** The owner's share typed, a whole percent from 1 to 100, as the server takes it. */
function readShare(typed: string): Read<number> {
  const share = Number(typed.trim().replace(/%$/, ''))
  if (typed.trim() === '' || !Number.isInteger(share) || share < 1 || share > 100) {
    return refuse('Enter your share as a whole percent from 1 to 100, like 25.')
  }
  return { ok: true, value: share }
}

/** Everything but the amount: the name, and a loan's terms or a home or car's loan and share. */
function readDetails(text: OwnedText, kind: OwnedItem['kind']): Read<OwnedEdit> {
  const fields = { name: text.name }
  if (isOwedKind(kind)) {
    const terms = readTerms(text)
    return terms.ok ? { ok: true, value: { ...fields, ...terms.value } } : terms
  }
  if (!carriesLoan(kind)) return { ok: true, value: fields }
  const share = readShare(text.share)
  if (!share.ok) return share
  return { ok: true, value: { ...fields, loanId: text.loanId || null, ownedPercent: share.value } }
}

/**
 * The form's text as what to save for a new thing of `kind`, or the first
 * thing to fix. Nothing is ever changed quietly: an amount below zero that
 * the kind can't hold, or a rate or payment that can't be read, is refused
 * with a sentence rather than saved as something else.
 */
export function readOwned(text: OwnedText, kind: OwnedItem['kind']): OwnedRead {
  const amount = readAmount(text.amount, kind)
  if (!amount.ok) return amount
  const details = readDetails(text, kind)
  return details.ok ? { ok: true, value: { ...details.value, amountCents: amount.value } } : details
}

/**
 * Whether the amount typed is the one the item has: the same cents, or still
 * blank on an older entry kept with no amount at all.
 */
function keepsAmount(typed: string, amountCents: number | null): boolean {
  if (typed.trim() === '') return amountCents === null
  return parseMoney(typed) === amountCents
}

/**
 * The form's text as what saving an edit of `item` sends, or the first thing
 * to fix, read as readOwned reads a new one. The amount and the loan are sent
 * only when they changed:
 * - an amount left as it was is not read again, so a new name alone keeps
 *   the day the amount was entered, and an older entry can still be renamed
 *   when it holds no amount or one the rules no longer allow (an "other"
 *   thing kept at -$500 from before them);
 * - a loan left as it was is not sent, so a tie made before the rules (one
 *   loan on two homes) never stands in the way of saving the rest.
 * A share left as it was is not sent either, so only what changed is saved.
 */
export function readEdit(text: OwnedText, item: OwnedItem): Read<OwnedEdit> {
  const amount = keepsAmount(text.amount, item.amountCents)
    ? null
    : readAmount(text.amount, item.kind)
  if (amount && !amount.ok) return amount
  const details = readDetails(text, item.kind)
  if (!details.ok) return details
  const { loanId, ownedPercent, ...rest } = details.value
  const edit: OwnedEdit = {
    ...rest,
    ...(loanId === undefined || loanId === item.loanId ? {} : { loanId }),
    ...(ownedPercent === undefined || ownedPercent === item.ownedPercent ? {} : { ownedPercent }),
  }
  return { ok: true, value: amount ? { ...edit, amountCents: amount.value } : edit }
}

/** A loan the form offers, by id, with the words its option shows. */
export interface LoanChoice {
  id: string
  label: string
}

/**
 * The loans a home or car can be tied to: every counted loan (never a card)
 * not tied to another of the things `owned`, since the server ties a loan to
 * one thing only, and always the one it is tied to now, even when hidden, so
 * the form shows the truth and None really unties it.
 */
export function loanChoices(
  accounts: Account[],
  item?: OwnedItem,
  owned: OwnedItem[] = [],
): LoanChoice[] {
  const tiedElsewhere = new Set(
    owned.filter((thing) => thing.id !== item?.id).map((thing) => thing.loanId),
  )
  const open = accounts
    .filter((account) => isLoan(account) && !account.hidden && account.id !== item?.id)
    .filter((account) => !tiedElsewhere.has(account.id))
    .map((account) => ({ id: account.id, label: account.name }))
  const tiedId = item?.loanId ?? null
  if (tiedId === null || open.some((choice) => choice.id === tiedId)) return open
  // Left out above, so hidden, or not in the accounts loaded yet: named from the item then.
  const tied = accounts.find((account) => account.id === tiedId)
  const name = tied?.name ?? item?.loanName ?? 'The loan tied to it'
  return [{ id: tiedId, label: tied?.hidden ? `${name} (hidden)` : name }, ...open]
}
