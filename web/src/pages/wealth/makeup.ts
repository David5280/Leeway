// What net worth is made of: what you own by the kind of thing it sits in
// (checking, savings, investing, retirement, pensions, homes, vehicles), and
// what you owe by kind (cards, loans), as shares of each side. It counts the
// accounts net worth counts, each on the side its balance falls: a card paid
// past zero holds money, and an overdrawn checking account owes it. Pure.

import { yourShare } from '../../../../server/src/domain/accountSharing'
import type { Account } from '../../api/client'
import { isCounted, isOwed } from '../../lib/accounts'
import { shareText } from '../../lib/money'
import { CATEGORY_COLORS } from '../../lib/theme'

/** The kinds this card names: every account kind, with homes and vehicles entered by hand on their own. */
export type MakeupKey =
  | 'checking'
  | 'savings'
  | 'retirement'
  | 'pension'
  | 'investment'
  | 'home'
  | 'vehicle'
  | 'credit_card'
  | 'loan'
  | 'other'

/** One kind of holding's part of a side. */
export interface MakeupPart {
  key: MakeupKey
  label: string
  cents: number
  color: string
  /** Its part of the side, 0 to 1. */
  part: number
}

/** Both sides of net worth, each biggest part first. */
export interface Makeup {
  own: MakeupPart[]
  owe: MakeupPart[]
  ownCents: number
  oweCents: number
}

interface KindLook {
  label: string
  /** What follows "is in" in the insight, like "savings" or "your home". */
  phrase: string
  color: string
}

// In listing order. Colors never repeat within a side, and a kind keeps its color on both.
const KINDS: Record<MakeupKey, KindLook> = {
  checking: { label: 'Checking', phrase: 'checking', color: CATEGORY_COLORS[0][1] },
  savings: { label: 'Savings', phrase: 'savings', color: CATEGORY_COLORS[2][1] },
  retirement: { label: 'Retirement', phrase: 'retirement', color: CATEGORY_COLORS[6][1] },
  pension: { label: 'Pensions', phrase: 'pensions', color: CATEGORY_COLORS[5][1] },
  investment: { label: 'Investing', phrase: 'investments', color: CATEGORY_COLORS[4][1] },
  home: { label: 'Home', phrase: 'your home', color: CATEGORY_COLORS[3][1] },
  vehicle: { label: 'Vehicles', phrase: 'vehicles', color: CATEGORY_COLORS[1][1] },
  credit_card: { label: 'Credit cards', phrase: 'credit cards', color: CATEGORY_COLORS[1][1] },
  loan: { label: 'Loans', phrase: 'loans', color: CATEGORY_COLORS[3][1] },
  other: { label: 'Other', phrase: 'other things', color: CATEGORY_COLORS[7][1] },
}
const ORDER = Object.keys(KINDS) as MakeupKey[]

type Counted = Pick<
  Account,
  | 'kind'
  | 'type'
  | 'subtype'
  | 'balanceCents'
  | 'leavingCents'
  | 'ownedPercent'
  | 'hidden'
  | 'unsharedAt'
>

/** Which kind an account counts under: a home or vehicle entered by hand is its own. */
export function makeupKey(account: Counted): MakeupKey {
  if (account.type === 'property' && account.subtype === 'home') return 'home'
  if (account.type === 'property' && account.subtype === 'vehicle') return 'vehicle'
  return account.kind
}

/** One side's totals by kind, biggest first, kinds of the same size in listing order. */
function side(entries: { key: MakeupKey; cents: number }[]): {
  parts: MakeupPart[]
  cents: number
} {
  const cents = entries.reduce((sum, one) => sum + one.cents, 0)
  const parts = ORDER.map((key) => ({
    key,
    label: KINDS[key].label,
    cents: entries.filter((one) => one.key === key).reduce((sum, one) => sum + one.cents, 0),
    color: KINDS[key].color,
    part: 0,
  }))
    .filter((part) => part.cents > 0)
    .map((part) => ({ ...part, part: part.cents / cents }))
    .sort((a, b) => b.cents - a.cents)
  return { parts, cents }
}

/**
 * What an account adds to net worth, below zero for money owed: the owner's
 * share of it, without money that has already landed in another account.
 */
export function worthOf(
  account: Pick<Account, 'type' | 'balanceCents' | 'leavingCents' | 'ownedPercent'>,
): number | null {
  if (account.balanceCents === null) return null
  const yours = yourShare(account.balanceCents - account.leavingCents, account.ownedPercent)
  // A debt account shows what is owed as a positive balance, so it counts the other way.
  return isOwed(account) ? -yours : yours
}

/** Net worth's two sides by kind, from the accounts it counts. */
export function wealthMakeup(accounts: readonly Counted[]): Makeup {
  const balances = accounts.filter(isCounted).flatMap((account) => {
    const cents = worthOf(account)
    return cents === null ? [] : [{ key: makeupKey(account), cents }]
  })
  const own = side(balances.filter((one) => one.cents > 0))
  const owe = side(
    balances.filter((one) => one.cents < 0).map((one) => ({ ...one, cents: -one.cents })),
  )
  return { own: own.parts, owe: owe.parts, ownCents: own.cents, oweCents: owe.cents }
}

/**
 * What the makeup says, in a sentence or two: where most of what you own
 * sits, and how what you owe weighs against it.
 */
export function makeupInsight(makeup: Makeup): string {
  const [top] = makeup.own
  const owned = top
    ? `${shareText(top.part)} of what you own is in ${KINDS[top.key].phrase}.`
    : 'You own nothing on record yet.'
  if (makeup.oweCents === 0) return `${owned} You owe nothing on cards or loans.`
  if (makeup.ownCents === 0) return `${owned} Everything on record is owed.`
  return `${owned} What you owe comes to ${shareText(makeup.oweCents / makeup.ownCents)} of it.`
}
