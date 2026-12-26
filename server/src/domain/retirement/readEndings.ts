// Which bills end, read with what their categories say of them: a payment
// filed as money moved, not spent, is no part of what is lived on.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { Bill } from '../bills.js'
import { listCategories, movesMoney } from '../categories.js'
import { endingsOf, type Ending } from './endings.js'

/** The payments that end among these bills, soonest first. */
export async function readEndings(db: Db, bills: Bill[], today: IsoDate): Promise<Ending[]> {
  return endingsOf(bills, movesMoney(await listCategories(db)), today)
}
