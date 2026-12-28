// The accounts put away for retirement, with what each holds today, the
// biggest first, so both looks lead their Retirement page with the same ones.
// A pension is not one: it pays a benefit and holds no balance.

import { useAction } from '../api/hooks'
import { worthOf } from '../pages/wealth/makeup'
import { isCounted } from './accounts'
import type { Held } from './investmentGrowth'

export interface RetirementAccount {
  id: string
  name: string
  /** The owner's own words about it, like the plan it was rolled over from. */
  note: string | null
  cents: number
  /** What is in it; undefined while that is read, or when its bank shares only the balance. */
  held: Held | undefined
}

export function useRetirementAccounts(): RetirementAccount[] {
  const accounts = useAction('list_accounts', { includeHidden: false }).data ?? []
  const invested = useAction('get_investments', {}).data?.accounts
  return accounts
    .filter((account) => account.kind === 'retirement' && isCounted(account))
    .map((account) => ({
      ...{ id: account.id, name: account.name, note: account.note, cents: worthOf(account) ?? 0 },
      held: invested?.find(({ accountId }) => accountId === account.id),
    }))
    .sort((a, b) => b.cents - a.cents)
}
