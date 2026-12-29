// Steady costs another company would gladly take over: insurance, internet and
// phone. The same thing can be had elsewhere, so a better price costs no fun at
// all, yet each just keeps coming and creeps up a little at a time. Beside one
// another, with what they cost around a year ago, they say where a quote is
// worth asking for.

import type { Db } from '../db/pool.js'
import { daysBetween, type IsoDate } from '../lib/dates.js'
import { median } from '../lib/money.js'
import { convertCadence, PER_YEAR } from '../lib/periods.js'
import { accountMasks } from './accounts.js'
import { isUnder } from './bankCode.js'
import { listEveryBill } from './bills.js'
import { neutralLabel } from './modelLabels.js'
import { shopsIn } from './peopleContext.js'
import { findSeries, recentHistory, type Found, type StoredTransaction } from './recurring.js'
import { seriesCodeOf } from './recurringSeries.js'
import { chargeKeys, patternFinds } from './untrackedRecurring.js'

export type ShopKind = 'insurance' | 'internet' | 'phone'

/** The bank's code for each kind. */
const KIND_CODES: [ShopKind, string][] = [
  ['insurance', 'GENERAL_SERVICES_INSURANCE'],
  ['internet', 'RENT_AND_UTILITIES_INTERNET_AND_CABLE'],
  ['phone', 'RENT_AND_UTILITIES_TELEPHONE'],
]

/** Less than this a year saves too little to be worth the calls. */
const LEAST_YEARLY_CENTS = 20_000
const MONTHS_A_YEAR = 12
/** Payments at least this long before the latest are from around a year ago. */
const YEAR_AGO_DAYS = 270
/** One old payment can be part of a month, so it takes two to say what it cost. */
const LEAST_BEFORE = 2

export interface ShopAround {
  key: string
  name: string
  /** Set when the name could be anyone's: what a model is shown instead (modelLabels.ts). */
  modelLabel?: string
  kind: ShopKind
  /** A month of it as it is now, what its bill says when one tracks it. */
  monthlyCents: number
  /** A month of it around a year ago; null when that was not seen. */
  beforeMonthlyCents: number | null
  yearlyCents: number
  /** Every payment looked at, oldest first. */
  payments: { date: IsoDate; amountCents: number }[]
}

const kindOf = (code: string): ShopKind | undefined =>
  KIND_CODES.find(([, broad]) => isUnder(code, broad))?.[0]

/** What one payment was around a year before the latest; null with too few to say. */
function yearAgo({ charges, last }: Found<StoredTransaction>): number | null {
  const old = charges.filter((one) => daysBetween(one.date, last.date) >= YEAR_AGO_DAYS)
  return old.length < LEAST_BEFORE ? null : median(old.map((one) => one.amountCents))
}

/** The steady costs worth a quote elsewhere, the dearest a year first. */
export async function readShopAround(db: Db, today: IsoDate): Promise<ShopAround[]> {
  const history = await recentHistory(db, today)
  const shops = shopsIn(history)
  const masks = await accountMasks(db)
  const bills = await listEveryBill(db, today)
  const found = findSeries(history, today, masks)
  return found
    .flatMap((one): ShopAround[] => {
      const { series, charges, last } = one
      const kind = kindOf(seriesCodeOf(charges))
      // A tracked bill follows its latest payments, so its price is the one Bills gives.
      const bill = bills.find((each) => patternFinds(each, chargeKeys(last, masks)))
      const yearlyCents = bill
        ? bill.monthlyCents * MONTHS_A_YEAR
        : Math.round(series.typicalAmountCents * PER_YEAR[series.cadence])
      if (!kind || series.direction !== 'out' || yearlyCents < LEAST_YEARLY_CENTS) return []
      const aMonth = (cents: number) => convertCadence(cents, series.cadence, 'month')
      const before = yearAgo(one)
      const modelLabel = neutralLabel(last, shops)?.label
      return [
        {
          key: series.key,
          name: series.name,
          ...(modelLabel && { modelLabel }),
          kind,
          monthlyCents: bill?.monthlyCents ?? aMonth(series.typicalAmountCents),
          beforeMonthlyCents: before === null ? null : aMonth(before),
          yearlyCents,
          payments: charges.map(({ date, amountCents }) => ({ date, amountCents })),
        },
      ]
    })
    .sort((a, b) => b.yearlyCents - a.yearlyCents)
}
