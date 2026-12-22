// The schedule paydays fall on, as the owner's pay sets it, and the pay period
// that closed on the latest of them. Safe to spend counts card charges from
// that payday (cashFlow.ts), and the playbook closes out what came before it.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import { periodContaining } from '../../lib/periods.js'
import { paydayFrom } from '../pay/payday.js'
import type { PaycheckPeriod } from '../pay/period.js'
import type { GivenPayday } from '../pay/periodPayday.js'
import { readCurrentPay } from '../pay/source.js'
import { periodConfig, type Settings } from '../settings.js'
import { closedPayPeriod, givenPayday, payScheduleOf, type ClosedPeriod } from './window.js'

/** A pay schedule as the history and the closed period read it. */
export interface PaySchedule {
  schedule: PaycheckPeriod
  given: GivenPayday | null
  /** The days the main job's paychecks landed, oldest first (landedOn); none for pay the owner entered alone. */
  landed: IsoDate[]
}

/** The schedule paydays fall on, and the payday the owner gave on it; null while no pay is known. */
export async function readPaySchedule(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<PaySchedule | null> {
  const pay = await readCurrentPay(db, settings, today)
  const { override } = settings.pay
  const schedule = payScheduleOf(
    periodConfig(settings),
    paydayFrom(pay, settings, today),
    pay,
    override,
  )
  const landed = pay.employer?.projection.paydays ?? []
  return schedule && { schedule, given: givenPayday(schedule, override), landed }
}

/**
 * The pay period that closed on the latest payday, which also starts the new
 * paycheck's period; null while no pay schedule is known.
 */
export async function readPayPeriod(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<ClosedPeriod | null> {
  const pay = await readPaySchedule(db, settings, today)
  return pay && closedPayPeriod(pay.schedule, today, pay.given)
}

/** The latest payday, today included; the start of the budget period while no pay is known. */
export async function readLatestPayday(
  db: Db,
  settings: Settings,
  today: IsoDate,
): Promise<IsoDate> {
  const period = await readPayPeriod(db, settings, today)
  return period?.end ?? periodContaining(today, periodConfig(settings)).start
}
