// The warning that a paycheck's spending money is on pace to run out, or has:
// the server's own rule and words, for Heads up on Home and the Inbox.

import { limitWarning, type LimitWarning } from '../../../server/src/domain/limitPace'
import { shortDate } from '../../../server/src/lib/words'
import { useAction } from '../api/hooks'
import { useApp } from './app'

/** Null while nothing needs saying, and while the limit cannot be read; `waiting` until it answers. */
export function useLimitWarning(): { warning: LimitWarning | null; waiting: boolean } {
  const { money, settings } = useApp()
  const { data, isPending } = useAction('get_spending_limit')
  const date = (day: string) => shortDate(day, settings.locale)
  return { warning: limitWarning(data ?? null, { money, date }), waiting: isPending }
}
