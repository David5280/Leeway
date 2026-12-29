// A charge from something the owner said they cancelled (cancelled.ts): the
// cancellation may not have gone through, and the sooner they ask, the likelier
// the money comes back. Pure: finds the charges, and words the alert.

import { addDays, type IsoDate } from '../../lib/dates.js'
import type { AccountAlert, AlertFormat } from '../accountAlerts.js'
import type { Bill } from '../bills.js'
import type { Cancelled } from '../cancelled.js'
import { merchantKey } from '../merchantKey.js'
import type { StoredTransaction } from '../recurring.js'
import type { AccountMasks } from '../safeName.js'
import { chargeKeys, patternFinds } from '../untrackedRecurring.js'
import type { LeakPlace } from './leakAlerts.js'

/** How many days such a charge is news. */
export const CHARGED_AGAIN_DAYS = 30

/** A charge made before the cancellation can take this many days to post. */
const POSTING_DAYS = 3

/** A shop sells other things too, so the charge has to be within this share of one it made before. */
const SAME_PRICE_SHARE = 0.25

export interface ChargedAgain {
  charge: StoredTransaction
  cancelledOn: IsoDate
}

/** The latest charge since each was cancelled, unless it was paid back or a bill tracks it again. */
export function findChargedAgain(
  history: StoredTransaction[],
  cancelled: Cancelled,
  bills: Bill[],
  masks: AccountMasks,
  today: IsoDate,
): ChargedAgain[] {
  return [...cancelled].flatMap(([key, cancelledOn]) => {
    const lines = history.filter((line) => merchantKey(line) === key)
    const stopsOn = addDays(cancelledOn, POSTING_DAYS)
    const before = lines.filter((line) => line.date <= stopsOn && line.amountCents > 0)
    const looksTheSame = ({ amountCents }: StoredTransaction) =>
      before.some(
        (old) => Math.abs(old.amountCents - amountCents) <= old.amountCents * SAME_PRICE_SHARE,
      )
    const charge = lines
      .filter((line) => line.date > stopsOn && line.date > addDays(today, -CHARGED_AGAIN_DAYS))
      .findLast((line) => line.amountCents > 0 && looksTheSame(line))
    if (!charge) return []
    const paidBack = lines.some(
      (line) => line.date >= charge.date && line.amountCents === -charge.amountCents,
    )
    const tracked = bills.some((bill) => patternFinds(bill, chargeKeys(charge, masks)))
    return paidBack || tracked ? [] : [{ charge, cancelledOn }]
  })
}

/** "Hulu charged you $18 on Nov 12, though you cancelled it on Oct 20. Ask for it back, and check that it is really cancelled." */
export function chargedAgainAlert(
  { charge, cancelledOn }: ChargedAgain,
  { accountId, accountName, merchant }: LeakPlace & { accountId: string },
  { money, date }: AlertFormat,
): AccountAlert {
  const { id, amountCents } = charge
  const said = `${merchant ?? 'Something'} charged you ${money(amountCents)} on ${date(charge.date)}, though you cancelled it on ${date(cancelledOn)}.`
  return {
    ...{ kind: 'charged_again', severity: 'warning', accountId, accountName },
    ...{ amountCents, count: 1, date: charge.date },
    message: `${said} Ask for it back, and check that it is really cancelled.`,
    summary: said,
    charge: { id, merchant, previousCents: null, previousId: null },
  }
}
