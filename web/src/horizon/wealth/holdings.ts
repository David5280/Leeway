// What the owner has and owes, by what the money is for: ready to use,
// growing for later, tied up in things, or owed. Built from the same accounts
// net worth counts, each on the side its balance falls. Pure.

import type { Account } from '../../api/client'
import { isCounted } from '../../lib/accounts'
import { makeupKey, worthOf, type MakeupKey } from '../../pages/wealth/makeup'

export interface Holding {
  id: string
  name: string
  cents: number
}

export interface HoldingGroup {
  tone: 'everyday' | 'save' | 'free' | 'owe'
  title: string
  /** What the money in it can do. */
  what: string
  cents: number
  /** Biggest first. */
  holdings: Holding[]
}

const GROUPS: Pick<HoldingGroup, 'tone' | 'title' | 'what'>[] = [
  { tone: 'everyday', title: 'Cash', what: 'Yours to use any day' },
  { tone: 'save', title: 'Growing', what: 'Working for later' },
  { tone: 'free', title: 'Things', what: 'Worth it only when sold' },
  { tone: 'owe', title: 'Owed', what: 'Every dollar paid off is a dollar kept' },
]

const CASH: readonly MakeupKey[] = ['checking', 'savings']
const GROWING: readonly MakeupKey[] = ['retirement', 'investment', 'pension']

function toneOf(key: MakeupKey, cents: number): HoldingGroup['tone'] {
  if (cents < 0) return 'owe'
  if (GROWING.includes(key)) return 'save'
  // A card paid past zero is money the bank gives back.
  return CASH.includes(key) || key === 'credit_card' ? 'everyday' : 'free'
}

/** The groups that hold anything, each with its accounts. */
export function holdingGroups(accounts: readonly Account[]): HoldingGroup[] {
  const holdings = accounts.filter(isCounted).flatMap((account) => {
    const cents = worthOf(account)
    if (!cents) return []
    return [
      {
        id: account.id,
        name: account.name,
        cents: Math.abs(cents),
        tone: toneOf(makeupKey(account), cents),
      },
    ]
  })
  return GROUPS.flatMap((group) => {
    const own = holdings
      .filter((one) => one.tone === group.tone)
      .sort((a, b) => b.cents - a.cents)
      .map(({ tone: _tone, ...holding }) => holding)
    if (own.length === 0) return []
    return [{ ...group, cents: own.reduce((sum, one) => sum + one.cents, 0), holdings: own }]
  })
}
