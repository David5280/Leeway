// What keeps a card charging interest: the part of its balance carried over
// from its last statement (plan_debt_payoff's carriedCents). While any is
// carried, new charges pay interest too, which is why What your cards cost
// counts the whole balance; once it is paid off, paying each statement in
// full charges nothing. Pure, so each wording is tested alone.

import type { DebtPlans } from '../../../api/client'

/** What each card carried over from its last statement, by account id; empty until read. */
export function carriedById(plans: Pick<DebtPlans, 'debts'> | undefined): Map<string, number> {
  return new Map((plans?.debts ?? []).map((debt) => [debt.id, debt.carriedCents]))
}

/** The carried part of a balance, 0 to 1. */
export function carriedPart(carriedCents: number, balanceCents: number): number {
  return balanceCents > 0 ? Math.min(1, carriedCents / balanceCents) : 0
}

/** Why a card charges interest, in a line; null while what it carried is not known. */
export function carriedWords(
  carriedCents: number | undefined,
  exact: (cents: number) => string,
): string | null {
  if (carriedCents === undefined) return null
  if (carriedCents === 0)
    return 'Nothing carried over, so paying each statement in full charges no interest.'
  return `${exact(carriedCents)} carried over from the last statement, so new charges pay interest too.`
}

/**
 * When the interest stops, under the monthly figure: once what carries over
 * is paid off, by the one debt-free date every screen gives, and what that
 * date assumes. Null with nothing carried or no date to give.
 */
export function stopsWords(carried: Map<string, number>, debtFree: string | null): string | null {
  const any = [...carried.values()].some((cents) => cents > 0)
  if (!any || debtFree === null) return null
  return `It stops about ${debtFree} on your plan, if new charges are paid off each month.`
}
