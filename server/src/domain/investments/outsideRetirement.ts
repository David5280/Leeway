// What the owner has invested outside retirement: money they could sell and
// use for anything, without the tax and penalty that taking it out of a
// retirement, health or college account brings.

import type { Db } from '../../db/pool.js'
import { sum } from '../../lib/money.js'
import type { IsoDate } from '../../lib/dates.js'
import { sellsFreely } from '../accountKinds.js'
import { isShared, yourShare } from '../accountSharing.js'
import { listAccounts } from '../accounts.js'
import { loadInvestments } from './read.js'
import { gainOf } from './summary.js'

export interface OutsideRetirement {
  investedCents: number
  /** Up or down on what was paid, on the holdings whose cost the bank gives; null when none are. */
  gainCents: number | null
}

export async function readOutsideRetirement(db: Db, today: IsoDate): Promise<OutsideRetirement> {
  const accounts = (await listAccounts(db)).filter(
    (account) => sellsFreely(account) && !account.hidden && isShared(account),
  )
  const ids = new Set(accounts.map((account) => account.id))
  const held = (await loadInvestments(db, today)).filter((one) => ids.has(one.accountId))
  return {
    investedCents: sum(
      accounts.map(({ balanceCents, ownedPercent }) => yourShare(balanceCents ?? 0, ownedPercent)),
    ),
    gainCents: gainOf(held.flatMap((one) => one.holdings))?.gainCents ?? null,
  }
}
