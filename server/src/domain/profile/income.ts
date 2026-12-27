// The owner's typical month: pay in from the current employer, spending out
// over the same recent stretch, and how often pay comes. Every number built
// on income (the profile, the savings rate, the check-in, the AI's summary,
// can-I-afford) reads it through typicalMonth, so none works out its own.
//
// Why it was wrong before: typical income was every deposit filed under an
// income category, averaged over the last three calendar months. After a job
// ended, those months held money family sent through Venmo or Zelle (filed
// as "Received from people"), a tax refund and a lump moved in from another
// bank, so they read as about $1,200 of pay a month, and spending was
// averaged over months shaped by the old job and the gap. Now pay is
// paychecks only (pay/current.ts), from the current employer's first
// paycheck on, and spending is measured over the same recent stretch, the
// weeks of holiday shopping skipped (usualDays.ts).

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { perMonth, type Cadence } from '../../lib/periods.js'
import { accountMasks } from '../accounts.js'
import { listBills } from '../bills.js'
import { listCategories, movesMoney, type Category } from '../categories.js'
import { essentialCentsOf, readEssentialMonths } from '../essentialMonths.js'
import { interestInSpending } from '../interestPaid.js'
import { firstTransactionDay } from '../monthlyTotals.js'
import { billPaymentsByRange, matchedBills } from '../paidToBills.js'
import type { CurrentPay, Employer } from '../pay/current.js'
import { namesBusiness } from '../pay/deposits.js'
import { ownMonthlyCents } from '../pay/ownPay.js'
import { readCurrentPay } from '../pay/source.js'
import { paydayFrom, paydaysAhead, type PaydaySource } from '../pay/payday.js'
import { payYearOf, type PayYear } from '../pay/payYear.js'
import { nextOwnPayday } from '../pay/periodPayday.js'
import type { Settings } from '../settings.js'
import { merchantDisplayName } from '../transactionName.js'
import { usualDaysOf, type UsualDays } from './usualDays.js'

/** One employer paying now. */
export interface PayingEmployer {
  /**
   * Named as the app names its deposits, only when the bank's text says it
   * is a business ("Acme Corp"): a household or a sole trader paying under
   * their own name ("JOHN SMITH DIR DEP") is a private person, never named
   * to the AI. Null otherwise.
   */
  name: string | null
  cadence: Cadence
  /** A usual paycheck from it. */
  typicalPayCents: number
  /** A usual month of pay from it. */
  monthlyCents: number
  since: IsoDate
  nextPayday: IsoDate
  /** True while it has paid once, so its cadence is a guess. */
  estimate: boolean
  /** True when its usual paycheck is the take-home a confirmed paystub shows (pay/paystubPay.ts). */
  fromPaystub?: boolean
}

/** Pay the owner entered that stands in for no job the bank shows (pay/ownPay.ts). */
export interface EnteredPay {
  cadence: Cadence
  /** One paycheck, as they entered it. */
  typicalPayCents: number
  monthlyCents: number
  nextPayday: IsoDate
}

export interface PaySchedule {
  /** How often the main employer pays; null when no employer is paying now. */
  cadence: Cadence | null
  /** Where the schedule came from; null when nothing gave one. */
  source: Exclude<PaydaySource, 'period_end'> | null
  /** A usual paycheck from the main employer, the one paying the most a month. */
  typicalPayCents: number | null
  /** The main employer's next payday: what safe to spend runs until. */
  nextPayday: IsoDate | null
  /** True while the main employer's cadence is unconfirmed: the next payday is a projection. */
  estimate: boolean
  /**
   * The main employer's name, as PayingEmployer names it, or null; null too
   * when the main pay is the owner's own, standing in for no job (`entered`).
   */
  employer: string | null
  /** Every employer paying now, the main one first: a second job counts beside the first. */
  employers: PayingEmployer[]
  /**
   * The pay the owner entered, when it stands in for no job found (none was
   * found as it was entered, or the job it was entered for stopped): it is
   * the main pay, and every employer listed counts beside it. Null when they
   * entered none, or it stands in for a job, which is then listed as that job.
   */
  entered: EnteredPay | null
  /** The first paycheck from any employer paying now: where typical income starts. */
  since: IsoDate | null
  /**
   * The twelve months ahead by paychecks in each, at the main pay's paycheck
   * (the owner's own when it stands in for no job): null when pay lands the
   * same number of times every month, or none is known.
   */
  year: PayYear | null
}

export interface MonthlyAverages {
  /** A month of pay from the current employer, take-home; null when no employer is paying now. */
  incomeCents: number | null
  /**
   * True while any employer's cadence is unconfirmed (one paycheck, or
   * paydays that fit two cadences): the month is the cautious projection.
   */
  incomeEstimated: boolean
  /**
   * Spending a month, transfers and card payments left out: everyday
   * spending and the bills as they are now. Null with too little history.
   */
  spendingCents: number | null
  /**
   * Spending in the essential categories: the owner's pick, or the ones found
   * by their codes and names with loan and child care payments filed
   * elsewhere (essentialSpending.ts), or all spending when none are.
   */
  essentialSpendingCents: number | null
  /**
   * Everyday spending: what a month's spending comes to less what went to
   * tracked bills, counted only for payments that fit a bill (paidToBills.ts),
   * so it never reads low. The one reading of usual spending beyond the bills.
   */
  everydaySpendingCents: number | null
  /** The part of it that is card interest, which ends with the debt; null with too little history. */
  interestCents: number | null
  /** The first day spending was measured from, or null with too little history. */
  spendingSince: IsoDate | null
  /**
   * The days spending was measured over, up to yesterday, a season of higher
   * spending left out; 0 with too little history.
   */
  spendingDays: number
}

/** The typical month and the pay it is built on, read once for every number that needs them. */
export interface TypicalMonth {
  pay: PaySchedule
  monthly: MonthlyAverages
  /** The paychecks themselves, for pay month by month (savings rates). */
  currentPay: CurrentPay
}

const sum = (cents: number[]) => cents.reduce((all, one) => all + one, 0)

/**
 * A month of the bills taken out of everyday spending, as they are now. One
 * with nothing to find its payments by is in everyday spending already, and one
 * filed as money moved is no spending.
 */
async function billsAMonth(db: Db, categories: Category[], today: IsoDate): Promise<number> {
  const moved = movesMoney(categories)
  const found = new Set((await matchedBills(db)).map((bill) => bill.id))
  const bills = (await listBills(db, today))
    .filter((bill) => found.has(bill.id))
    .filter(({ categoryId }) => categoryId === null || !moved.has(categoryId))
  return sum(bills.map((bill) => bill.monthlyCents))
}

/**
 * Spending a month: what the window's days show beyond the bills, and the
 * bills as they are now, so a new loan counts from the day it is tracked and
 * a price change at once. With it, its essential share over those days.
 */
async function monthlySpending(
  db: Db,
  settings: Settings,
  today: IsoDate,
  window: UsualDays | null,
) {
  if (window === null) {
    return {
      spendingCents: null,
      essentialSpendingCents: null,
      everydaySpendingCents: null,
      interestCents: null,
    }
  }
  // One at a time: db may be a transaction's client, which runs one query at once.
  // The same reading the emergency fund's essentials go by (essentialMonths.ts).
  const stretches = await readEssentialMonths(db, window.ranges)
  const categories = await listCategories(db)
  // Posted only, as the spending it comes out of is.
  const paidToBills = await billPaymentsByRange(db, window.ranges, false)
  const { essentialCategoryIds } = settings.savingsPlan
  const essential = sum(stretches.map((s) => essentialCentsOf(categories, s, essentialCategoryIds)))
  const spentCents = sum(stretches.map((stretch) => stretch.spentCents))
  // A refund can net a bill's category below what was paid, so never below zero.
  const everydayCents = Math.max(0, spentCents - sum(paidToBills))
  const everydaySpendingCents = perMonth(everydayCents, window.days)
  return {
    spendingCents: everydaySpendingCents + (await billsAMonth(db, categories, today)),
    essentialSpendingCents: perMonth(essential, window.days),
    everydaySpendingCents,
    interestCents: perMonth(await interestInSpending(db, window.ranges), window.days),
  }
}

/** The first paycheck from any employer paying now, or null with none. */
export function payingSince(pay: CurrentPay): IsoDate | null {
  const firsts = pay.employers.map((employer) => employer.firstPaycheck).sort()
  return firsts[0] ?? null
}

/** An employer's name, only when it names a business (see PayingEmployer), never an account mask. */
function employerName(employer: Employer, masks: string[]): string | null {
  return namesBusiness(employer.newest) ? merchantDisplayName(employer.newest, { masks }) : null
}

/** The owner's own pay when it stands in for no job: the main pay, with no employer for it. */
function enteredPay(pay: CurrentPay, settings: Settings, today: IsoDate): EnteredPay | null {
  const { override } = settings.pay
  if (!override || pay.employer) return null
  return {
    cadence: override.cadence,
    typicalPayCents: override.amountCents,
    monthlyCents: ownMonthlyCents(override),
    nextPayday: nextOwnPayday(override, today),
  }
}

/** How often pay comes and when next, as the profile and an agent read it. */
async function payScheduleOf(
  db: Db,
  pay: CurrentPay,
  settings: Settings,
  today: IsoDate,
): Promise<PaySchedule> {
  const payday = paydayFrom(pay, settings, today)
  const source = payday.source === 'period_end' ? null : payday.source
  // Named only as the app names deposits: never an account number or mask.
  const masks = await accountMasks(db)
  const employers = pay.employers.map((employer) => ({
    name: employerName(employer, masks),
    cadence: employer.cadence,
    typicalPayCents: employer.paycheckCents,
    monthlyCents: employer.monthlyCents,
    since: employer.firstPaycheck,
    nextPayday: employer.nextPayday,
    estimate: employer.estimate,
    ...(employer.fromPaystub ? { fromPaystub: true } : {}),
  }))
  return {
    cadence: source ? payday.cadence : null,
    source,
    typicalPayCents: pay.paycheckCents,
    nextPayday: source ? payday.date : null,
    estimate: payday.estimate,
    // The main pay's payer: never a job the owner's own pay only counts beside.
    employer: pay.employer ? employerName(pay.employer, masks) : null,
    employers,
    entered: enteredPay(pay, settings, today),
    since: payingSince(pay),
    year: yearAheadOf(pay, settings, today, source ? payday.cadence : null),
  }
}

/** The year ahead by paychecks a month, on the paydays get_pay and safe to spend go by. */
function yearAheadOf(
  pay: CurrentPay,
  settings: Settings,
  today: IsoDate,
  cadence: Cadence | null,
): PayYear | null {
  const paycheckCents = enteredPay(pay, settings, today)?.typicalPayCents ?? pay.paycheckCents
  if (!cadence || paycheckCents === null) return null
  return payYearOf({ cadence, paycheckCents }, today, (last) =>
    paydaysAhead(pay, settings, today, last),
  )
}

/** The usual days a typical month is measured over, for an owner paid by the job they have since `since`. */
export const readUsualDays = async (db: Db, since: IsoDate | null, today: IsoDate) =>
  usualDaysOf(today, since, await firstTransactionDay(db))

/** The owner's typical month as of today: the one place income and spending are worked out. */
export async function typicalMonth(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<TypicalMonth> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const currentPay = await readCurrentPay(db, settings, today)
  const window = await readUsualDays(db, payingSince(currentPay), today)
  const spending = await monthlySpending(db, settings, today, window)
  return {
    pay: await payScheduleOf(db, currentPay, settings, today),
    monthly: {
      incomeCents: currentPay.monthlyCents,
      incomeEstimated: currentPay.estimate,
      ...spending,
      spendingSince: window?.start ?? null,
      spendingDays: window?.days ?? 0,
    },
    currentPay,
  }
}
