// Reads what the leak checks need, finds the leaks (duplicates.ts,
// priceRises.ts), the yearly charges about to come back (renewals.ts) and the
// bills charged for the first time (newBills.ts) and what charged after it was
// cancelled (chargedAgain.ts), and words them as account alerts
// (leakAlerts.ts, renewalAlert.ts, newBillAlert.ts), with the time to file
// taxes beside them (tax/fileAlert.ts), as money lost to waiting. Only
// charges a merchant made are read (merchantCharges.ts), so a payment to a
// person, and so their name, never reaches an alert. Even then an alert names
// the merchant only when the bank's data says it is one (leakNames.ts).

import type { Db } from '../../db/pool.js'
import { addDays, type IsoDate } from '../../lib/dates.js'
import type { AccountAlert, AlertFormat } from '../accountAlerts.js'
import { accountMasks } from '../accounts.js'
import { listEveryBill } from '../bills.js'
import { readCancelled } from '../cancelled.js'
import { countedSql } from '../counted.js'
import { historyReader, type HistoryReader, type StoredTransaction } from '../recurring.js'
import { fileAlert } from '../tax/fileAlert.js'
import { readTimeToFile, type TimeToFile } from '../tax/lastRefund.js'
import { untrackedSeries, type UntrackedSeries } from '../untrackedRecurring.js'
import { chargedAgainAlert, findChargedAgain, type ChargedAgain } from './chargedAgain.js'
import {
  DUPLICATE_HISTORY_DAYS,
  findDoubleCharges,
  findDuplicates,
  type ChargeLine,
  type DuplicateCharge,
} from './duplicates.js'
import { duplicateAlert, priceRiseAlert } from './leakAlerts.js'
import { leakNames } from './leakNames.js'
import { isMerchantCharge, type CodedLine } from './merchantCharges.js'
import { findPriceRises, type PriceRise, type RepeatingCharge } from './priceRises.js'
import { newBillAlert } from './newBillAlert.js'
import { findNewBills } from './newBills.js'
import { renewalAlert } from './renewalAlert.js'
import { renewalsDue, type DueRenewal } from './renewals.js'

/** Every leak found now, before it is worded. */
export interface Leaks {
  duplicates: DuplicateCharge[]
  /** Every charge made more than once still news, refunded ones too: what tells a bill paid twice. */
  doubles: DuplicateCharge[]
  rises: PriceRise[]
  /** Yearly charges likely back soon. */
  renewals: DueRenewal[]
  /** First charges that look like bills nothing tracks yet. */
  newBills: StoredTransaction[]
  /** Charges from what the owner said they cancelled. */
  chargedAgain: ChargedAgain[]
  /** The last tax refund while filing now would bring the next one sooner. */
  timeToFile: TimeToFile | null
  /**
   * The name an alert may show for each charge read, by the charge's id, or
   * null when it should name no one (leakNames.ts). Read while the bank's
   * codes are still on the line, before the leak checks drop them.
   */
  names: Map<string, string | null>
}

/** A charge line without the bank's codes, once isMerchantCharge has read them. */
function withoutCodes({
  providerCategoryPrimary: _primary,
  providerCategoryDetailed: _detailed,
  ...line
}: CodedLine): ChargeLine {
  return line
}

/**
 * Posted charges and refunds of the last DUPLICATE_HISTORY_DAYS, today
 * included, on any account, that a merchant charged (merchantCharges.ts).
 * Transfers between the owner's own accounts and charges the owner left out
 * of totals are aside. Pending lines are left out: one and the posted line it
 * became are a single charge.
 */
async function postedCharges(db: Db, today: IsoDate): Promise<CodedLine[]> {
  const { rows } = await db.query<CodedLine>(
    `SELECT t.id, t.account_id AS "accountId", t.date, t.name,
       t.merchant_name AS "merchantName", t.amount_cents AS "amountCents",
       t.provider_category_primary AS "providerCategoryPrimary",
       t.provider_category_detailed AS "providerCategoryDetailed"
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     WHERE NOT t.pending AND NOT t.excluded AND t.date > $1 AND t.date <= $2
       AND ${countedSql()}
     ORDER BY t.date, t.id`,
    [addDays(today, -DUPLICATE_HISTORY_DAYS), today],
  )
  return rows.filter(isMerchantCharge)
}

/** A stored charge as the leak checks read it, with the bank's codes kept for isMerchantCharge. */
function codedLine(charge: StoredTransaction): CodedLine {
  return {
    id: charge.id,
    // Every stored transaction has an account; only detection's input type leaves it optional.
    accountId: charge.accountId!,
    date: charge.date,
    name: charge.name,
    merchantName: charge.merchantName,
    amountCents: charge.amountCents,
    providerCategoryPrimary: charge.providerCategoryPrimary,
    providerCategoryDetailed: charge.providerCategoryDetailed,
  }
}

/** A repeating series of money out, its lines with the bank's codes still on. */
interface CodedSeries {
  cadence: RepeatingCharge['cadence']
  lines: CodedLine[]
}

/**
 * Repeating money out that a merchant charges (merchantCharges.ts). A series
 * with any line a merchant did not charge (a payment to a person, cash, a
 * check, a transfer or a bank fee) is left out whole: its amount is the
 * owner's choice, not a price, and its name may be a person's.
 */
function codedSeries(found: UntrackedSeries[]): CodedSeries[] {
  return found
    .filter(({ series }) => series.direction === 'out')
    .map(({ series, charges }) => ({ cadence: series.cadence, lines: charges.map(codedLine) }))
    .filter(({ lines }) => lines.every(isMerchantCharge))
}

/** A coded series as the rise check reads it, once the codes are read. */
const asRepeating = ({ cadence, lines }: CodedSeries): RepeatingCharge => ({
  cadence,
  charges: lines.map(withoutCodes),
})

/** Repeating money out that a merchant charges (codedSeries), each as the rise check reads it. */
export function repeatingCharges(found: UntrackedSeries[]): RepeatingCharge[] {
  return codedSeries(found).map(asRepeating)
}

/** Reads a caller has already started, so the history behind them is read once. */
interface LeakReads {
  history?: HistoryReader
  /** The untracked series, when the caller lists the suggestions too. */
  series?: Promise<UntrackedSeries[]>
}

/** Every leak there is now. */
export async function listLeaks(
  db: Db,
  today: IsoDate,
  {
    history = historyReader(db, today),
    series = untrackedSeries(db, today, history),
  }: LeakReads = {},
): Promise<Leaks> {
  const [coded, found, masks, renewals, past, bills, cancelled, timeToFile] = await Promise.all([
    postedCharges(db, today),
    series,
    accountMasks(db),
    history().then((past) => renewalsDue(db, today, past)),
    history(),
    listEveryBill(db, today),
    readCancelled(db),
    readTimeToFile(db, today),
  ])
  // Only what a merchant charged, never money sent to a person.
  const newBills = findNewBills(past, bills, masks, today).filter((one) =>
    isMerchantCharge(codedLine(one)),
  )
  const chargedAgain = findChargedAgain(past, cancelled, bills, masks, today).filter(({ charge }) =>
    isMerchantCharge(codedLine(charge)),
  )
  const repeating = codedSeries(found)
  const named = [
    ...coded,
    ...repeating.flatMap(({ lines }) => lines),
    ...renewals.map(({ charge }) => codedLine(charge)),
    ...newBills.map(codedLine),
    ...chargedAgain.map(({ charge }) => codedLine(charge)),
  ]
  const charges = coded.map(withoutCodes)
  return {
    duplicates: findDuplicates(charges, today),
    doubles: findDoubleCharges(charges, today),
    rises: findPriceRises(repeating.map(asRepeating), today),
    renewals,
    newBills,
    chargedAgain,
    timeToFile,
    names: leakNames(named, masks),
  }
}

/** Reads the leaks once, on the first call, and hands every later call the same read. */
export type LeakReader = () => Promise<Leaks>

/**
 * A LeakReader for one request or one notifier run, so the alerts it lists
 * more than once (each reads about 400 days of history) share a single read.
 */
export function leakReader(db: Db, today: IsoDate, history: HistoryReader): LeakReader {
  let read: Promise<Leaks> | undefined
  return () => (read ??= listLeaks(db, today, { history }))
}

/**
 * The alerts for leaks on these accounts (keyed by id, with the names the
 * app shows), in the order of ALERT_KINDS. A leak on any other account is left out.
 * Each alert names the merchant of the charge it points at when `names` has
 * one for it, and no one otherwise.
 */
export function leakAlerts(
  {
    duplicates,
    rises,
    renewals,
    newBills,
    chargedAgain,
    timeToFile,
    names,
  }: Omit<Leaks, 'doubles'>,
  accountNames: Map<string, string>,
  format: AlertFormat,
): AccountAlert[] {
  const merchantOf = (chargeId: string) => names.get(chargeId) ?? null
  const doubles = duplicates.flatMap((duplicate) => {
    const accountName = accountNames.get(duplicate.accountId)
    if (accountName === undefined) return []
    const merchant = merchantOf(duplicate.charges.at(-1)!.id)
    return [duplicateAlert(duplicate, { accountName, merchant }, format)]
  })
  const risen = rises.flatMap((rise) => {
    const accountName = accountNames.get(rise.charge.accountId)
    if (accountName === undefined) return []
    return [priceRiseAlert(rise, { accountName, merchant: merchantOf(rise.charge.id) }, format)]
  })
  /** Where a stored charge was made, or null on an account not asked for. */
  const placeOf = (charge: StoredTransaction) => {
    // Every stored transaction has an account; only detection's input type leaves it optional.
    const accountId = charge.accountId!
    const accountName = accountNames.get(accountId)
    return accountName === undefined
      ? null
      : { accountId, accountName, merchant: merchantOf(charge.id) }
  }
  const returning = renewals.flatMap((renewal) => {
    const place = placeOf(renewal.charge)
    return place ? [renewalAlert(renewal, place, format)] : []
  })
  const first = newBills.flatMap((charge) => {
    const place = placeOf(charge)
    return place ? [newBillAlert(charge, place, format)] : []
  })
  const again = chargedAgain.flatMap((one) => {
    const place = placeOf(one.charge)
    return place ? [chargedAgainAlert(one, place, format)] : []
  })
  const refundTo = timeToFile && accountNames.get(timeToFile.accountId)
  const taxes = timeToFile && refundTo ? [fileAlert(timeToFile, refundTo, format)] : []
  return [...again, ...doubles, ...risen, ...returning, ...first, ...taxes]
}
