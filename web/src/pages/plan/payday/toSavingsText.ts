// Plain words for the paycheck's move to savings (get_payday_playbook's
// toSavings): where it goes, and when it is $0, why and when that changes.
// Pure, so each wording is tested alone.

import type { Playbook } from '../../../api/client'
import { countedAccounts, type EmergencyView } from '../../../lib/emergencyText'

export type ToSavings = Playbook['toSavings']

/**
 * Where the money goes, from the emergency fund's counted accounts:
 *   - accounts: the accounts it counts, by name;
 *   - hand: the fund is a count the owner keeps by hand;
 *   - link: nothing counts yet, so the owner should link a savings account
 *     (a checking account counts only when the owner picks it for the fund).
 */
export type SavingsHome =
  { kind: 'accounts'; names: string[] } | { kind: 'hand' } | { kind: 'link' }

/** Where savings land, by the fund's own view; link while there is none to read. */
export function savingsHome(view: EmergencyView | null): SavingsHome {
  const names = view ? countedAccounts(view).map((account) => account.name) : []
  if (names.length > 0) return { kind: 'accounts', names }
  return view?.counts === 'hand' ? { kind: 'hand' } : { kind: 'link' }
}

/** Names in a sentence: "A", "A and B", "A, B and C". */
function listed(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** Where to move it, as a sentence, for a home with somewhere to go. */
export function homeWords(home: SavingsHome): string {
  switch (home.kind) {
    case 'accounts':
      return `Move it to ${listed(home.names)}.`
    case 'hand':
      return 'Add it to the emergency fund you keep by hand.'
    case 'link':
      return 'Link a savings account to keep it apart from spending money.'
  }
}

/**
 * Why nothing goes to savings this paycheck, and when that changes:
 * "Your plan pays cards first, starting with Sapphire Reserve, which costs
 * about $70 a month in interest. Savings starts once they're paid off,
 * about Mar 2027." `debtFree` is the month the owner's plan clears the
 * cards (plan_debt_payoff's yourPlan), null while it is not known.
 */
export function heldWords(
  toSavings: ToSavings,
  money: (cents: number) => string,
  debtFree: string | null,
): string {
  switch (toSavings.heldBy) {
    case 'short':
      return 'Bills, minimums and essentials need all of this paycheck and more.'
    case 'cards': {
      const card = toSavings.firstCard!
      const cost =
        card.interestCents > 0
          ? `, which costs about ${money(card.interestCents)} a month in interest`
          : ''
      const start = debtFree ? ` Savings starts once they're paid off, about ${debtFree}.` : ''
      return `Your plan pays cards first, starting with ${card.name}${cost}.${start}`
    }
    case 'spending':
      return 'Bills, cards and spending money take all of this paycheck.'
    case null:
      return ''
  }
}

/** How full the emergency fund is, 0 to 100; 0 while it has no target to fill. */
export function fundPercent(view: Pick<EmergencyView, 'savedCents' | 'targetCents'>): number {
  if (view.targetCents <= 0) return 0
  return Math.min(100, Math.round((view.savedCents / view.targetCents) * 100))
}
