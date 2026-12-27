// Sinking fund suggestions from stored data: reads the bills and the
// history, and lets detect.ts find the yearly and irregular costs among
// them, leaving out any already added or dismissed.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { accountMasks } from '../accounts.js'
import { listBills, type Bill } from '../bills.js'
import { lastHolidays, readHolidays } from '../holidays.js'
import { textKey } from '../merchantKey.js'
import { neutralLabel } from '../modelLabels.js'
import { shopsIn } from '../peopleContext.js'
import { recentHistory, type StoredTransaction } from '../recurring.js'
import type { AccountMasks } from '../safeName.js'
import type { Settings } from '../settings.js'
import { merchantDisplayName } from '../transactionName.js'
import {
  billFunds,
  fundSuggestions,
  holidayFund,
  findRenewals,
  type FundSuggestion,
  type Renewal,
  type ShownCharge,
} from './detect.js'
import { dismissedFundKeys, settledKeys } from './funds.js'

/** Whether a tracked bill already covers a cost, as its match pattern reads the shown name. */
function billCovers(bills: Bill[], name: string): boolean {
  const key = textKey(name)
  return bills.some((bill) => {
    const pattern = bill.matchPattern ? textKey(bill.matchPattern) : ''
    return pattern !== '' && key.includes(pattern)
  })
}

/** The charges in the history that renew once a year, less those a tracked bill covers. */
function untrackedRenewals(
  history: StoredTransaction[],
  today: IsoDate,
  bills: Bill[],
  masks: AccountMasks,
): Renewal<StoredTransaction>[] {
  const shops = shopsIn(history)
  const shown = (tx: StoredTransaction): ShownCharge | null => {
    const label = neutralLabel(tx, shops)
    // Money sent through a payment app or moved between accounts is never a cost to save for.
    if (label && label.kind !== 'unknown') return null
    const name = merchantDisplayName(tx, { masks })
    return label ? { name, modelLabel: label.label } : { name }
  }
  return findRenewals(history, today, shown).filter(({ fund }) => !billCovers(bills, fund.name))
}

/**
 * The yearly charges the owner has not planned for yet: no bill tracks them,
 * no sinking fund saves for them, and none was dismissed as a suggestion.
 */
export async function unplannedRenewals(
  db: Db,
  today: IsoDate,
  history: StoredTransaction[],
): Promise<Renewal<StoredTransaction>[]> {
  const [bills, masks, settled] = await Promise.all([
    listBills(db, today),
    accountMasks(db),
    settledKeys(db),
  ])
  return untrackedRenewals(history, today, bills, masks).filter(
    ({ fund }) => !settled.has(fund.key),
  )
}

/**
 * The charges that come once a year, saved for or not, less those a tracked
 * bill covers and those the owner said are no yearly cost: what a usual month
 * spreads over the year instead of taking as a monthly habit.
 */
export async function yearlyCharges(db: Db, today: IsoDate): Promise<StoredTransaction[]> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const history = await recentHistory(db, today)
  const bills = await listBills(db, today)
  const masks = await accountMasks(db)
  const dismissed = await dismissedFundKeys(db)
  return untrackedRenewals(history, today, bills, masks)
    .filter(({ fund }) => !dismissed.has(fund.key))
    .map(({ charge }) => charge)
}

/** The costs worth a sinking fund that are not one yet, surest first. */
export async function findFundSuggestions(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<FundSuggestion[]> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const history = await recentHistory(db, today)
  const bills = await listBills(db, today)
  const masks = await accountMasks(db)
  const settled = await settledKeys(db)
  const holidays = await readHolidays(db, settings, lastHolidays(today), today)
  return fundSuggestions(
    [
      ...billFunds(bills),
      ...untrackedRenewals(history, today, bills, masks).map(({ fund }) => fund),
      holidayFund(holidays, today),
    ],
    settled,
  )
}
