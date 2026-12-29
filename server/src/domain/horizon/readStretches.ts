// The paychecks ahead, read fresh: the paydays, and every bill and card
// payment due before the last one looked at, a bill charged to a card on its
// own day, since the paycheck it falls in pays for it. The one read behind
// Home's next paychecks and what a paycheck keeps for a later one
// (playbook/keepAhead.ts).

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { listAccounts } from '../accounts.js'
import { readBillsAhead, readCardBills } from '../billsAhead.js'
import { paydaysAhead } from '../pay/payday.js'
import { readCurrentPay } from '../pay/source.js'
import type { PaycheckSplit } from '../playbook/split.js'
import type { Settings } from '../settings.js'
import {
  dueAhead,
  paydaysNeededTo,
  stretchesAhead,
  stretchesEnd,
  type Stretch,
  type StretchFacts,
} from './stretches.js'

const EVERYDAY_KINDS = new Set(['essentials', 'fun', 'set_aside'])

/** What a plan's lines give everyday spending and set-asides, less anything already spent. */
export const everydayOf = (
  lines: (PaycheckSplit['lines'][number] & { doneCents?: number })[],
): number =>
  lines
    .filter((line) => EVERYDAY_KINDS.has(line.kind))
    .reduce((sum, line) => sum + Math.max(0, line.amountCents - (line.doneCents ?? 0)), 0)

/** For a look at the paychecks ahead alone, where what there is now plays no part. */
export const NOTHING_NOW = { cashCents: 0, everydayLeftCents: 0 }

/** The stretches from today, each paycheck ahead as the steady one (playbook/steady.ts). */
export async function readStretches(
  db: Db,
  settings: Settings,
  today: IsoDate,
  steady: PaycheckSplit,
  now: Pick<StretchFacts, 'cashCents' | 'everydayLeftCents'>,
  /** How far to look at the least, on to the next payday; the weeks ahead unless more is asked for. */
  leastDays?: number,
): Promise<Stretch[]> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const pay = await readCurrentPay(db, settings, today)
  const paydays = paydaysAhead(pay, settings, today, paydaysNeededTo(today, leastDays))
  const end = stretchesEnd(today, paydays, leastDays)
  const accounts = await listAccounts(db, false)
  const bills = await readBillsAhead(db, accounts, today, end)
  const onCards = await readCardBills(db, accounts, today, end)
  const facts = {
    ...now,
    today,
    paydays,
    paycheckCents: steady.paycheckCents,
    due: dueAhead([...bills, ...onCards], end),
    everydayPerPaycheckCents: everydayOf(steady.lines),
  }
  return stretchesAhead(facts, end)
}
