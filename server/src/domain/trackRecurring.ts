// Tracking a recurring charge as a bill or a subscription in one step:
// everything it needs is already known from the charges found (recurring.ts),
// so the owner taps once and an assistant calls once, both through
// trackRecurring. Which of the two it is comes from the owner's choice, or the
// guess made from the charges when none is given. It stays editable afterwards
// like any other bill, and deleting it undoes this. A steady bill is tracked
// unasked after each bank sync (trackSteadyBills).

import { notFound } from '../errors.js'
import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { billInputSchema, createBill, type Bill, type BillInput } from './bills.js'
import { billByBankCode } from './recurringSeries.js'
import { namedByKey, untracked, untrackedSeries, type Untracked } from './untrackedRecurring.js'

/** The longest bill name kept, as billInputSchema allows. */
const NAME_LIMIT = 80

/** A bill or a subscription. */
export type BillKind = BillInput['kind']

/**
 * The bill a series becomes, matched by the key the asker was given, as the
 * kind chosen or, with none chosen, the kind its charges suggest.
 */
export function billFromSeries(
  { series, shownKey }: Untracked,
  forAssistant: boolean,
  kind: BillKind = series.suggestedKind,
) {
  return billInputSchema.parse({
    name: series.name.slice(0, NAME_LIMIT),
    kind,
    amountCents: series.typicalAmountCents,
    cadence: series.cadence,
    // The next charge expected is the first due date to track.
    anchorDate: series.nextDate,
    matchPattern: forAssistant ? shownKey : series.key,
    categoryId: series.categoryId,
    autopay: false,
  })
}

/**
 * Tracks a recurring charge as a bill or a subscription: its name, typical
 * amount, cadence, next date as the due date, category and account. The
 * owner's app passes the series' own key; an assistant passes the key it was
 * given, made from the shown name, and its bill reads shown names. Only money
 * going out is a bill.
 */
export async function trackRecurring(
  db: Db,
  key: string,
  today: IsoDate,
  { forAssistant = false, kind }: { forAssistant?: boolean; kind?: BillKind } = {},
): Promise<Bill> {
  const found = (await untracked(db, today)).find(
    (one) => one.series.direction === 'out' && namedByKey(one, key, forAssistant),
  )
  if (!found) throw notFound('Recurring charge')
  return trackSeries(db, found, today, forAssistant, kind)
}

/** The bill for a series found, saved with the account it is paid from. */
function trackSeries(
  db: Db,
  found: Untracked,
  today: IsoDate,
  forAssistant: boolean,
  kind?: BillKind,
): Promise<Bill> {
  return createBill(
    db,
    billFromSeries(found, forAssistant, kind),
    today,
    { byAssistant: forAssistant },
    // A bill whose amount moves (a utility) would alert most cycles, so it never does.
    { accountId: found.series.accountId, amountVaries: found.series.amountVaries },
  )
}

/** Charges a bill has repeated, at the least, before it is plainly steady enough to track unasked. */
export const STEADY_COUNT = 6

/**
 * Tracks every steady bill no bill tracks yet, unasked: money out the bank
 * itself files as a bill (insurance, a utility, a loan), never a guess from
 * the amounts, so a payment to a person never is one; repeated STEADY_COUNT
 * times or more, so safe to spend holds it without a tap. Subscriptions stay
 * suggestions, the owner's to keep or not. Each is tracked once: its series
 * is marked dismissed too, so deleting the bill never brings it back.
 */
export async function trackSteadyBills(db: Db, today: IsoDate): Promise<Bill[]> {
  const steady = (await untrackedSeries(db, today)).filter(
    ({ series, charges, dismissed }) =>
      !dismissed &&
      series.direction === 'out' &&
      series.count >= STEADY_COUNT &&
      billByBankCode(charges),
  )
  const tracked: Bill[] = []
  for (const found of steady) {
    tracked.push(await trackSeries(db, found, today, false, 'bill'))
    await db.query(
      'INSERT INTO dismissed_recurring (merchant_key) VALUES ($1) ON CONFLICT DO NOTHING',
      [found.series.key],
    )
  }
  return tracked
}
