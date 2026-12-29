// The yearly costs the months ahead have to pay as they come: those Leeway
// expects again that no bill tracks and nothing is saved for. Once one is
// saved for, its share is out of every month already (setAsides).

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { YearlyCost } from '../retirement/freeMoney.js'
import type { Settings } from '../settings.js'
import { findFundSuggestions } from '../sinkingFunds/suggest.js'
import { monthsUntil } from './debtFreeBy.js'

export async function readYearlyCosts(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<YearlyCost[]> {
  const found = await findFundSuggestions(db, settings, today)
  return found
    .filter((one) => one.billId === null)
    .map(({ name, amountCents, dueDate, modelLabel }) => ({
      ...{ name, amountCents, inMonths: monthsUntil(today, dueDate) },
      ...(modelLabel && { modelLabel }),
    }))
}
