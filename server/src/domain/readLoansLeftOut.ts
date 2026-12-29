// The loans Leeway knows only by their payment, from the owner's own bills
// and accounts (billFinancing.ts).

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { listAccounts } from './accounts.js'
import { loansLeftOut, type LoanLeftOut } from './billFinancing.js'
import { listBills } from './bills.js'

export async function readLoansLeftOut(db: Db, today: IsoDate): Promise<LoanLeftOut[]> {
  // A loan hidden from net worth is one the owner knows is out, so hidden ones answer too.
  const [bills, accounts] = await Promise.all([listBills(db, today), listAccounts(db, true)])
  return loansLeftOut(bills, accounts)
}
