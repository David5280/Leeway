// Bank fees nobody has to pay: a monthly charge for having an account, another
// bank's cash machine, a late or bounced payment, a card used abroad. Each is
// small, so a year of them side by side is what shows them. Interest has a
// record of its own (interestPaid.ts), and a yearly card fee is left out, since
// it is a price the owner may well mean to pay.
//
// Read by the bank's own codes, and by its words only for the monthly charge,
// which banks file under "other". A fee given back nets out.

import type { Db } from '../db/pool.js'
import { addDays, addMonths, daysBetween, maxDate, type IsoDate } from '../lib/dates.js'
import { accountNames } from './accounts.js'
import { rangeParams, WHOLE_IN_RANGES_SQL } from './categoryTotals.js'

export type FeeKind = 'monthly' | 'late' | 'overdraft' | 'atm' | 'foreign'

const KIND_OF_CODE: Record<string, FeeKind> = {
  BANK_FEES_LATE_FEES: 'late',
  BANK_FEES_OVERDRAFT_FEES: 'overdraft',
  BANK_FEES_INSUFFICIENT_FUNDS: 'overdraft',
  BANK_FEES_ATM_FEES: 'atm',
  BANK_FEES_FOREIGN_TRANSACTION_FEES: 'foreign',
}

const OTHER_FEES = 'BANK_FEES_OTHER_BANK_FEES'
const MONTHLY_WORDS = /\bmonthly\b.*\b(?:service|maintenance|account)\b/i

/** A fee this long ago may well be over: past a month and a half, even a monthly one has skipped. */
const LATELY_DAYS = 45

/** One line of a bank fee, as read from an account. */
export interface FeeLine {
  accountId: string
  date: IsoDate
  name: string
  /** Below 0 when it was given back. */
  amountCents: number
  code: string | null
}

export interface AvoidableFee {
  kind: FeeKind
  accountId: string
  accountName: string
  /** What it came to over the year, less any given back. */
  totalCents: number
  /** How many times it was charged. */
  count: number
  lastOn: IsoDate
  /** Whether it was charged lately, so it is likely to come again. */
  still: boolean
}

export interface AvoidableFees {
  /** The day the year looked at starts. */
  since: IsoDate
  totalCents: number
  /** The dearest first, each account's own. */
  fees: AvoidableFee[]
}

function kindOf({ code, name }: FeeLine): FeeKind | null {
  if (code === OTHER_FEES) return MONTHLY_WORDS.test(name) ? 'monthly' : null
  return KIND_OF_CODE[code ?? ''] ?? null
}

/** The fees among these lines, one entry for each kind on each account. Pure. */
export function avoidableFeesOf(
  lines: FeeLine[],
  accountNames: ReadonlyMap<string, string>,
  { since, today }: { since: IsoDate; today: IsoDate },
): AvoidableFees {
  const byKind = new Map<string, FeeLine[]>()
  for (const line of lines) {
    const kind = kindOf(line)
    if (!kind) continue
    const key = `${kind} ${line.accountId}`
    byKind.set(key, [...(byKind.get(key) ?? []), line])
  }
  const fees = [...byKind.values()]
    .map((group): AvoidableFee => {
      const charged = group.filter((line) => line.amountCents > 0)
      const lastOn = charged.map((line) => line.date).reduce(maxDate, since)
      const { accountId } = group[0]!
      return {
        ...{ kind: kindOf(group[0]!)!, accountId, accountName: accountNames.get(accountId)! },
        totalCents: group.reduce((sum, line) => sum + line.amountCents, 0),
        count: charged.length,
        lastOn,
        still: daysBetween(lastOn, today) <= LATELY_DAYS,
      }
    })
    .filter((fee) => fee.totalCents > 0)
    .sort((a, b) => b.totalCents - a.totalCents)
  return { since, totalCents: fees.reduce((sum, fee) => sum + fee.totalCents, 0), fees }
}

/** The last twelve months of them, from every account the owner counts. */
export async function readAvoidableFees(db: Db, today: IsoDate): Promise<AvoidableFees> {
  const since = addMonths(today, -12)
  const { rows } = await db.query<FeeLine>(
    `SELECT t.account_id AS "accountId", t.date, t.name, t.amount_cents AS "amountCents",
       t.provider_category_detailed AS code
     ${WHOLE_IN_RANGES_SQL} AND t.provider_category_primary = 'BANK_FEES'`,
    rangeParams([{ start: since, end: addDays(today, 1) }], false),
  )
  return avoidableFeesOf(rows, await accountNames(db), { since, today })
}
