// What the money in a category is for, as the Spending page tells it.

import type { SpendingJob } from '../../../../server/src/domain/spendingDays'
import { useAction } from '../../api/hooks'

/** Looks up a category's job; undefined until it is read, and for money that is not spending. */
export function useJobOf(): (categoryId: string) => SpendingJob | undefined {
  const { data } = useAction('get_spending_lately')
  return (categoryId) => data?.categories.find((one) => one.categoryId === categoryId)?.job
}
