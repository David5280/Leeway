// Tracking a recurring charge as a bill or a subscription in one step:
// everything it needs is already known from the charges found (recurring.ts),
// so the owner taps once and an assistant calls once, both through
// trackRecurring. Which of the two it is comes from the owner's choice, or the
// guess made from the charges when none is given. It stays editable afterwards
// like any other bill, and deleting it undoes this.

import { notFound } from '../errors.js'
import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { billInputSchema, createBill, type Bill, type BillInput } from './bills.js'
import { namedByKey, untracked, type Untracked } from './untrackedRecurring.js'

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
  return createBill(
    db,
    billFromSeries(found, forAssistant, kind),
    today,
    { byAssistant: forAssistant },
    // A bill whose amount moves (a utility) would alert most cycles, so it never does.
    { accountId: found.series.accountId, amountVaries: found.series.amountVaries },
  )
}
