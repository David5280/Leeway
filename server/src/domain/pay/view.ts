// The owner's pay as the Payday screen and an assistant see it: what the
// paychecks show (and whether the owner confirmed it), their own pay if they
// entered one, and the pay every figure goes by. Employers are named the way
// the app names deposits, never with an account number or mask, and only
// when the payer is a business: a payroll paid in a person's name is not
// named at all.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { Cadence } from '../../lib/periods.js'
import { accountMasks } from '../accounts.js'
import type { Settings } from '../settings.js'
import { merchantDisplayName } from '../transactionName.js'
import type { PayCadence } from './cadence.js'
import type { CurrentPay, Employer } from './current.js'
import { namesBusiness } from './deposits.js'
import {
  employerIdOf,
  isConfirmed,
  jobStopped,
  ownMonthlyCents,
  replacedIndex,
  withOwnersPay,
  type PayOverride,
  type PaySettings,
} from './ownPay.js'
import { paydayFrom, paydaysAhead } from './payday.js'
import { nextOwnPayday } from './periodPayday.js'
import { paycheckPeriod, type PaycheckPeriod } from './period.js'
import { payerKeyOf, type Paycheck } from './paychecks.js'
import { payYearOf, type PayYear } from './payYear.js'
import { withPayerSalt } from './salt.js'
import { readFoundPay } from './source.js'

export interface FoundEmployer {
  /** Tells employers apart without naming them. */
  id: string
  /** Null when the payer is not a business, so no person is named. */
  name: string | null
  paycheckCents: number
  cadence: Cadence
  /** Its paychecks over a year, spread across twelve months. */
  monthlyCents: number
  nextPayday: IsoDate
  lastPaycheck: IsoDate
  paychecks: number
  /** True until a second paycheck (or the owner) confirms how often it pays. */
  estimate: boolean
  /** True when the owner said this job's pay is right, and it still pays that way. */
  confirmed: boolean
  /** True when the owner's own pay stands in for this job's. */
  replaced: boolean
}

/** What the paychecks show, the main employer first. */
export interface FoundPay {
  employers: FoundEmployer[]
  paycheckCents: number
  cadence: Cadence
  monthlyCents: number
  nextPayday: IsoDate
  estimate: boolean
  /** Whether the owner said a job's pay is right, and it still pays that way (any job). */
  confirmed: boolean
  /**
   * True when the owner said an earlier reading was right, but the paychecks
   * no longer show that employer paying on that cadence: their word no
   * longer holds.
   */
  confirmationStale: boolean
}

/** Where the pay every figure goes by came from. */
export type PaySource = 'found' | 'confirmed' | 'yours'

/** The pay every figure goes by. */
export interface PayInUse {
  /** Where the main pay came from: confirmed only when the main job is the one confirmed. */
  source: PaySource
  paycheckCents: number
  cadence: Cadence
  monthlyCents: number
  /** The one payday every figure goes by (payday.ts), a paycheck budget period's when it has one. */
  nextPayday: IsoDate
  /** The paycheck expected that day: with two jobs, the one that lands then. */
  nextPaycheckCents: number
  estimate: boolean
}

/** The owner's own pay, its next payday stepped on to the next one to come. */
export interface YourPay extends PayOverride {
  /** What it comes to in a month. */
  monthlyCents: number
  /**
   * True when the job it was entered for has stopped paying: it then
   * counts beside every job still paying, until the owner updates it.
   */
  jobStopped: boolean
  /** True when it stands in for no job and counts beside every job paying. */
  besideJobs: boolean
}

export interface PayView {
  /** Null when no employer is paying now. */
  found: FoundPay | null
  /** The owner's own pay; null when they gave none. */
  yours: YourPay | null
  /** Null with neither paychecks found nor the owner's own pay. */
  pay: PayInUse | null
  /** The newest paycheck from an employer paying now. */
  lastPaycheck: { date: IsoDate; amountCents: number } | null
  /** The main employer's paydays seen, oldest first. */
  paydays: IsoDate[]
  /**
   * A paycheck budget period on the schedule of the pay in use (the owner's
   * own when they entered it, else the paychecks'), for the period picker.
   */
  period: PaycheckPeriod | null
  /**
   * The year ahead by paychecks a month, for pay every week or two weeks;
   * null for other pay, or with none.
   */
  year: PayYear | null
}

type Namer = (employer: Employer) => string | null

function foundEmployer(
  employer: Employer,
  pay: PaySettings,
  name: Namer,
  replaced: boolean,
): FoundEmployer {
  const confirmed = isConfirmed(employer, pay)
  return {
    id: employerIdOf(employer, pay),
    name: name(employer),
    paycheckCents: employer.paycheckCents,
    cadence: employer.cadence,
    monthlyCents: employer.monthlyCents,
    nextPayday: employer.nextPayday,
    lastPaycheck: employer.lastPaycheck,
    paychecks: employer.paychecks,
    // Confirming a job settles it; another job's own guess still stands.
    estimate: employer.estimate && !confirmed,
    confirmed,
    replaced,
  }
}

/** The key an employer's paychecks are grouped by (paychecks.ts). */
const keyOf = (employer: Employer) => payerKeyOf(employer.newest)

/** The main employer's paychecks, oldest first. */
function mainPaychecks(pay: CurrentPay): Paycheck[] {
  if (!pay.employer) return []
  const key = keyOf(pay.employer)
  return pay.paychecks.filter((paycheck) => paycheck.payerKey === key)
}

/** The newest paycheck from any employer paying now. */
function newestPaycheck(pay: CurrentPay): Paycheck | undefined {
  const paying = new Set(pay.employers.map(keyOf))
  return pay.paychecks.filter((paycheck) => paying.has(paycheck.payerKey)).at(-1)
}

function foundOf(reading: CurrentPay, settings: Settings, name: Namer): FoundPay | null {
  const main = reading.employer
  if (!main) return null
  const replaced = replacedIndex(reading.employers, settings.pay)
  const employers = reading.employers.map((employer, i) =>
    foundEmployer(employer, settings.pay, name, i === replaced),
  )
  // The confirmation follows its job by id, wherever that job ranks now.
  const confirmed = employers.some((employer) => employer.confirmed)
  return {
    employers,
    paycheckCents: main.paycheckCents,
    cadence: main.cadence,
    monthlyCents: reading.monthlyCents!,
    nextPayday: reading.nextPayday!,
    estimate: employers.some((employer) => employer.estimate),
    confirmed,
    // A confirmation of a reading the paychecks no longer show is said, not kept quiet.
    confirmationStale: settings.pay.confirmed !== null && !confirmed,
  }
}

function inUseOf(
  pay: CurrentPay,
  settings: Settings,
  found: FoundPay | null,
  today: IsoDate,
): PayInUse | null {
  if (pay.paycheckCents === null || pay.nextPayday === null) return null
  let source: PaySource = 'found'
  if (settings.pay.override) source = 'yours'
  // A lower ranked job confirmed leaves the main pay shown as found.
  else if (found?.employers[0]?.confirmed) source = 'confirmed'
  return {
    source,
    paycheckCents: pay.paycheckCents,
    cadence: pay.cadence!,
    monthlyCents: pay.monthlyCents!,
    // The payday get_cash_flow and safe to spend go by, even when a paycheck
    // budget period keeps another schedule than the paychecks.
    nextPayday: paydayFrom(pay, settings, today).date,
    nextPaycheckCents: pay.nextPaycheckCents ?? pay.paycheckCents,
    estimate: pay.estimate,
  }
}

/**
 * The paycheck budget period for the pay in use: on the owner's own
 * schedule when they entered their pay, else on the one the main
 * employer's paychecks keep; null with neither.
 */
export function periodOfPay(
  found: CurrentPay,
  override: PayOverride | null,
): PaycheckPeriod | null {
  if (override) return paycheckPeriod(override.cadence, override.nextPayday)
  const paydays = mainPaychecks(found).map((paycheck) => paycheck.date)
  if (!found.employer || paydays.length === 0) return null
  const { cadence, lastPaycheck } = found.employer
  return paycheckPeriod(cadence as PayCadence, lastPaycheck, paydays)
}

/** The owner's own pay as shown: its next payday stepped on to the next one to come. */
function yoursOf(found: CurrentPay, pay: PaySettings, today: IsoDate): YourPay | null {
  const { override } = pay
  if (!override) return null
  const { amountCents, cadence } = override
  return {
    amountCents,
    cadence,
    nextPayday: nextOwnPayday(override, today),
    monthlyCents: ownMonthlyCents(override),
    jobStopped: jobStopped(found.employers, pay),
    besideJobs: found.employers.length > 0 && replacedIndex(found.employers, pay) === -1,
  }
}

/** The view, from pay as the paychecks show it (confirmed, where it is). Pure. */
export function payViewOf(
  found: CurrentPay,
  settings: Settings,
  today: IsoDate,
  name: Namer,
): PayView {
  const { override } = settings.pay
  const shown = foundOf(found, settings, name)
  const last = newestPaycheck(found)
  // The pay every figure goes by: the paychecks found, with the owner's word laid over.
  const current = withOwnersPay(found, settings.pay, today)
  const pay = inUseOf(current, settings, shown, today)
  return {
    found: shown,
    yours: yoursOf(found, settings.pay, today),
    pay,
    lastPaycheck: last ? { date: last.date, amountCents: last.amountCents } : null,
    paydays: mainPaychecks(found).map((paycheck) => paycheck.date),
    period: periodOfPay(found, override),
    year: pay && payYearOf(pay, today, (last) => paydaysAhead(current, settings, today, last)),
  }
}

/** Names an employer as the app names its deposits, only when the payer is a business. */
function employerNamer(masks: string[]): Namer {
  return (employer) =>
    namesBusiness(employer.newest) ? merchantDisplayName(employer.newest, { masks }) : null
}

/** The owner's pay as the Payday screen shows it, read fresh, its payer ids keyed with the saved salt. */
export async function readPayView(db: Db, given: Settings, today: IsoDate): Promise<PayView> {
  const settings = await withPayerSalt(db, given)
  const found = await readFoundPay(db, settings, today)
  return payViewOf(found, settings, today, employerNamer(await accountMasks(db)))
}
