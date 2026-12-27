// An example year of paychecks for tests: $2,900 every two weeks, rent on the
// 1st, a car payment on the 10th and insurance once a year, worked out by the
// server's own functions. Every name and amount is made up.

import {
  yearOf,
  type PaycheckYear,
  type ExpectedCost,
} from '../../../server/src/domain/horizon/paycheckYear'
import { stretchesAhead, type DueItem } from '../../../server/src/domain/horizon/stretches'
import { addDays } from '../lib/dates'

const TODAY = '2026-03-10'
const PAYDAYS = Array.from({ length: 27 }, (_, i) => addDays('2026-03-20', i * 14))
const MONTHS = Array.from({ length: 12 }, (_, i) => {
  const month = i + 4
  return month > 12
    ? `2027-${String(month - 12).padStart(2, '0')}`
    : `2026-${String(month).padStart(2, '0')}`
})

const bill = (name: string, date: string, amountCents: number): DueItem => ({
  ...{ name, date, amountCents, billId: name, accountId: null, estimated: false },
})

/** The example year, with more due, or expected once a year, when a test asks for it. */
export function examplePaycheckYear(
  more: DueItem[] = [],
  expected: ExpectedCost[] = [],
): PaycheckYear {
  const due = [
    ...MONTHS.flatMap((month) => [
      bill('Rent', `${month}-01`, 110_000),
      bill('Car payment', `${month}-10`, 45_000),
    ]),
    bill('Insurance', '2026-06-20', 160_000),
    ...more,
  ].sort((a, b) => a.date.localeCompare(b.date))
  const facts = {
    ...{ today: TODAY, paydays: PAYDAYS, due, paycheckCents: 290_000 },
    ...{ cashCents: 0, everydayLeftCents: 0, everydayPerPaycheckCents: 150_000 },
  }
  // The months with a third payday among them.
  return yearOf(stretchesAhead(facts, PAYDAYS.at(-1)), ['2026-05-01', '2026-10-01'], expected)
}
