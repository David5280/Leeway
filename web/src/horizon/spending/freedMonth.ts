// What spending less in one place would do for everything else: the same
// money each month, free for the owner's list instead. It is the Horizon's own
// look ahead with that much more in it (outcome.ts), so what it promises here
// is what Home would then show. Pure.

import { DAYS_A_MONTH } from '../../../../server/src/lib/periods'
import type { Horizon } from '../outcome'

/** An amount over some days, as a month of it. */
export const aMonth = (cents: number, days: number): number =>
  Math.round((cents / days) * DAYS_A_MONTH)

/** The Horizon with this much more free every month; its plan stays, to compare with. */
export function withFreed(horizon: Horizon, freedCents: number): Horizon {
  const { ahead, later } = horizon
  return {
    ...horizon,
    ahead: ahead && {
      ...ahead,
      facts: { ...ahead.facts, monthlyCents: ahead.facts.monthlyCents + freedCents },
    },
    later: later && { ...later, monthlyCents: later.monthlyCents + freedCents },
  }
}
