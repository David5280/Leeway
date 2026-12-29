// What sets the months ahead apart from one another, as every plan reads it:
// what the first of them holds (pay/firstMonth.ts), and the yearly costs they
// pay as they come: those Leeway expects again that no bill tracks and nothing
// is saved for. Once one is saved for, its share is out of every month
// already (setAsides).

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { Cadence } from '../../lib/periods.js'
import { firstMonthFrom } from '../pay/firstMonth.js'
import { paydaysAhead } from '../pay/payday.js'
import { readCurrentPay } from '../pay/source.js'
import type { FreeMoney, YearlyCost } from '../retirement/freeMoney.js'
import type { Settings } from '../settings.js'
import { findFundSuggestions } from '../sinkingFunds/suggest.js'
import { monthsUntil } from './debtFreeBy.js'

export type MonthShape = Pick<FreeMoney, 'costs' | 'firstMonth'>

async function readYearlyCosts(db: Db, settings: Settings, today: IsoDate): Promise<YearlyCost[]> {
  const found = await findFundSuggestions(db, settings, today)
  return found
    .filter((one) => one.billId === null)
    .map(({ name, amountCents, dueDate, modelLabel }) => ({
      ...{ name, amountCents, inMonths: monthsUntil(today, dueDate) },
      ...(modelLabel && { modelLabel }),
    }))
}

export async function readMonthShape(
  db: Db,
  settings: Settings,
  today: IsoDate,
  payCadence: Cadence,
): Promise<Required<MonthShape>> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const costs = await readYearlyCosts(db, settings, today)
  const pay = await readCurrentPay(db, settings, today)
  const firstMonth = firstMonthFrom(today, payCadence, (last) =>
    paydaysAhead(pay, settings, today, last),
  )
  return { costs, firstMonth }
}
