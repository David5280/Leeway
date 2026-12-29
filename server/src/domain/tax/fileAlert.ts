// Time to file taxes, as an account alert: every W-2 is due by the end of
// January, and the last refund says one sooner is worth having. Pure wording;
// lastRefund.ts finds the refund and the days it is worth saying.

import type { AccountAlert, AlertFormat } from '../accountAlerts.js'
import type { TimeToFile } from './lastRefund.js'

/** "Your W-2s should be in, so you can file your taxes. Your last refund, $1,500, came Apr 20." */
export function fileAlert(
  { transactionId, accountId, refundCents, cameOn, soonOn }: TimeToFile,
  accountName: string,
  { money, date }: AlertFormat,
): AccountAlert {
  const last = `Your last refund, ${money(refundCents)}, came ${date(cameOn)}`
  return {
    ...{ kind: 'time_to_file', severity: 'info', accountId, accountName },
    ...{ amountCents: refundCents, count: 1, date: soonOn },
    message: `Your W-2s should be in, so you can file your taxes. ${last}. File online now and one could land around ${date(soonOn)}. It may be more or less this time.`,
    summary: `You can file your taxes now. ${last}.`,
    charge: { id: transactionId, merchant: null, previousCents: null, previousId: null },
  }
}
