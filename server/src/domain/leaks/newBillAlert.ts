// A bill charged for the first time, as an account alert. Pure wording: the
// charge comes in already found (newBills.ts). It may never come again, so
// the words ask, and like a leak it names the merchant only when the name is
// safe to show (leakNames.ts).

import type { AccountAlert, AlertFormat } from '../accountAlerts.js'
import type { StoredTransaction } from '../recurring.js'
import type { LeakPlace } from './leakAlerts.js'

/** "Acme Power charged you for the first time: $120 on Nov 12. If it will keep coming, track it as a bill so your plan counts it." */
export function newBillAlert(
  charge: StoredTransaction,
  { accountId, accountName, merchant }: LeakPlace & { accountId: string },
  { money, date }: AlertFormat,
): AccountAlert {
  const { id, amountCents } = charge
  const said = `${merchant ?? 'Something that looks like a bill'} charged you for the first time: ${money(amountCents)} on ${date(charge.date)}.`
  return {
    ...{ kind: 'new_bill', severity: 'info', accountId, accountName },
    ...{ amountCents, count: 1, date: charge.date },
    message: `${said} If it will keep coming, track it as a bill so your plan counts it.`,
    summary: said,
    charge: { id, merchant, previousCents: null, previousId: null },
  }
}
