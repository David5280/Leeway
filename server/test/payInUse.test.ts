// The pay every figure goes by (pay/inUse.ts): a month of it holds as many
// paychecks as the schedule its paydays rest on. Pure.

import { describe, expect, it } from 'vitest'
import { currentPay } from '../src/domain/pay/current.js'
import { payInUse } from '../src/domain/pay/inUse.js'
import { settingsSchema } from '../src/domain/settings.js'
import { monthlyOf } from '../src/domain/pay/ownPay.js'
import { paycheck } from './fixtures/pay.js'

const TODAY = '2026-12-26'

/** Paid on days that fit every two weeks and twice a month alike, and a café on the side. */
const DEPOSITS = [
  paycheck('2026-11-13', 300_000),
  paycheck('2026-11-26', 300_000),
  paycheck('2026-12-11', 300_000),
  paycheck('2026-12-24', 300_000),
  paycheck('2026-12-18', 40_000, 'CORNER CAFE PAYROLL'),
].sort((a, b) => a.date.localeCompare(b.date))

const paidEvery = (frequency: 'biweekly' | 'weekly') =>
  settingsSchema.parse({ period: { kind: 'paycheck', frequency, anchorDate: '2026-12-25' } })

describe('payInUse', () => {
  const found = currentPay(DEPOSITS, TODAY)
  const side = found.employers[1]!.monthlyCents

  it('counts 26 paychecks a year when the budget runs from payday to payday every two weeks', () => {
    // Alone, the paychecks read the cautious way: 24 a year.
    expect(found.employer!.monthlyCents).toBe(600_000)
    const pay = payInUse(found, paidEvery('biweekly'), TODAY)
    expect(pay.employer!.monthlyCents).toBe(monthlyOf(300_000, 'biweek'))
    expect(pay.employers[0]).toBe(pay.employer)
    expect(pay.monthlyCents).toBe(monthlyOf(300_000, 'biweek') + side)
    // Still for the owner to confirm.
    expect(pay.estimate).toBe(true)
  })

  it('keeps the cautious count on a budget that says nothing of these paydays', () => {
    expect(payInUse(found, settingsSchema.parse({}), TODAY)).toBe(found)
    expect(payInUse(found, paidEvery('weekly'), TODAY)).toBe(found)
  })

  it('leaves no pay as none', () => {
    const none = currentPay([], TODAY)
    expect(payInUse(none, paidEvery('biweekly'), TODAY)).toBe(none)
  })
})
