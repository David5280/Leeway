// The pay every figure goes by: what the paychecks show, with the owner's
// word laid over it (ownPay.ts), counted as often as their budget says it
// comes. Paydays that fit every two weeks and twice a month alike are read as
// the fewer paychecks a year (current.ts). But a budget that runs from
// payday to payday has its schedule, and every payday ahead rests on it
// (payday.ts), so a month of pay has to hold the same number of them. Pure.

import type { IsoDate } from '../../lib/dates.js'
import { periodConfig, type Settings } from '../settings.js'
import type { CurrentPay } from './current.js'
import { monthlyOf, withOwnersPay } from './ownPay.js'
import { PAY_CADENCE } from './period.js'

/** A month of the main job's pay counted on the budget's schedule, when it runs on that job's paydays. */
function onBudgetSchedule(pay: CurrentPay, settings: Settings): CurrentPay {
  const config = periodConfig(settings)
  const main = pay.employer
  if (!main || config.kind !== 'paycheck' || PAY_CADENCE[config.frequency] !== main.cadence) {
    return pay
  }
  const employer = { ...main, monthlyCents: monthlyOf(main.paycheckCents, main.cadence) }
  return {
    ...pay,
    employer,
    employers: pay.employers.map((one) => (one === main ? employer : one)),
    monthlyCents: pay.monthlyCents! - main.monthlyCents + employer.monthlyCents,
  }
}

export const payInUse = (found: CurrentPay, settings: Settings, today: IsoDate): CurrentPay =>
  onBudgetSchedule(withOwnersPay(found, settings.pay, today), settings)
