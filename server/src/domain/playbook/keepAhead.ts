// What a paycheck keeps in checking for a later one. Bills bunch up, so a
// paycheck with few due can be followed by one that cannot cover its own; the
// plan keeps what that one lacks before sending the rest to cards or savings
// (split.ts), rather than leave it to a card.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { neededFrom } from '../horizon/coverShort.js'
import { NOTHING_NOW, readStretches } from '../horizon/readStretches.js'
import { sparesOf } from '../horizon/stretches.js'
import type { Settings } from '../settings.js'
import type { PaycheckSplit, SplitDebt, SplitFacts } from './split.js'

/**
 * What to keep for the paychecks from `nextPayday` on, and the first that
 * needs it; null when each covers its own. A card free of interest asks for
 * nothing: what is charged to it is paid from everyday money.
 */
export async function readKeepAhead(
  db: Db,
  settings: Settings,
  today: IsoDate,
  { steady, debts, nextPayday }: { steady: PaycheckSplit; debts: SplitDebt[]; nextPayday: IsoDate },
): Promise<SplitFacts['keepAhead']> {
  const stretches = await readStretches(db, settings, today, steady, NOTHING_NOW)
  const free = new Set(debts.filter((debt) => debt.startsCharging).map((debt) => debt.accountId))
  const asking = stretches.map((stretch) => ({
    ...stretch,
    due: stretch.due.filter((item) => !free.has(item.accountId ?? '')),
  }))
  return neededFrom(asking, sparesOf(asking), nextPayday)
}
