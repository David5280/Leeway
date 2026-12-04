// What net worth is made of: what you own by the kind of account it sits in
// (checking, savings, investing, retirement, pensions), and what you owe by kind
// (cards, loans), as shares of each side. It counts the accounts net worth
// counts, each on the side its balance falls: a card paid past zero holds
// money, and an overdrawn checking account owes it. Pure.

import type { Account } from '../../api/client'
import { isCounted, isOwed } from '../../lib/accounts'
import {
  ACCOUNT_KINDS,
  KIND_INFO,
  type AccountKind,
} from '../../../../server/src/domain/accountKinds'
import { shareText } from '../../lib/money'
import { CATEGORY_COLORS } from '../../lib/theme'

/** One kind of account's part of a side. */
export interface MakeupPart {
  key: AccountKind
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

/** One color for each kind, wherever it shows, so a kind reads the same on both sides. */
const KIND_COLORS: Record<AccountKind, string> = {
  checking: CATEGORY_COLORS[0][1],
  savings: CATEGORY_COLORS[2][1],
  investment: CATEGORY_COLORS[4][1],
  retirement: CATEGORY_COLORS[6][1],
  pension: CATEGORY_COLORS[5][1],
  credit_card: CATEGORY_COLORS[1][1],
  loan: CATEGORY_COLORS[3][1],
  other: CATEGORY_COLORS[7][1],
}

type Counted = Pick<Account, 'kind' | 'type' | 'balanceCents' | 'hidden' | 'unsharedAt'>

/** One side's totals by kind, biggest first, kinds of the same size in the usual order. */
function side(entries: { kind: AccountKind; cents: number }[]): {
  parts: MakeupPart[]
  cents: number
} {
  const cents = entries.reduce((sum, one) => sum + one.cents, 0)
  const parts = ACCOUNT_KINDS.map((kind) => ({
    key: kind,
    label: KIND_INFO[kind].label,
    cents: entries.filter((one) => one.kind === kind).reduce((sum, one) => sum + one.cents, 0),
    color: KIND_COLORS[kind],
    part: 0,
  }))
    .filter((part) => part.cents > 0)
    .map((part) => ({ ...part, part: part.cents / cents }))
    .sort((a, b) => b.cents - a.cents)
  return { parts, cents }
}

/** Net worth's two sides by kind of account, from the accounts it counts. */
export function wealthMakeup(accounts: readonly Counted[]): Makeup {
  const balances = accounts.filter(isCounted).flatMap((account) => {
    const { balanceCents } = account
    if (balanceCents === null) return []
    // A debt account shows what is owed as a positive balance, so it counts the other way.
    return [{ kind: account.kind, cents: isOwed(account) ? -balanceCents : balanceCents }]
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
    ? `${top.label} holds ${shareText(top.part)} of what you own.`
    : 'You own nothing on record yet.'
  if (makeup.oweCents === 0) return `${owned} You owe nothing on cards or loans.`
  if (makeup.ownCents === 0) return `${owned} Everything on record is owed.`
  return `${owned} What you owe comes to ${shareText(makeup.oweCents / makeup.ownCents)} of it.`
}
