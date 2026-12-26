// Which last payments are still news on Home. Every name and amount is made up.

import { describe, expect, it } from 'vitest'
import type { Bill } from '../src/domain/bills.js'
import { finishedLately, NEWS_DAYS } from '../src/domain/horizon/finished.js'
import { addDays } from '../src/lib/dates.js'

const TODAY = '2026-12-20'

const loan = (fields: Partial<Bill>) =>
  ({
    id: 'boat',
    name: 'Boat loan',
    monthlyCents: 30_000,
    lastDueOn: '2026-12-01',
    paymentsLeft: 0,
    ...fields,
  }) as Bill

describe('finishedLately', () => {
  it('has the ones that had their last payment lately, the latest first', () => {
    const car = loan({ id: 'car', name: 'Car loan', lastDueOn: '2026-12-14' })
    expect(finishedLately([loan({}), car], TODAY)).toEqual([
      { billId: 'car', name: 'Car loan', monthlyCents: 30_000, lastDueOn: '2026-12-14' },
      { billId: 'boat', name: 'Boat loan', monthlyCents: 30_000, lastDueOn: '2026-12-01' },
    ])
  })

  it('leaves out one still to pay, one that goes on, and one that is no longer news', () => {
    const last = addDays(TODAY, -NEWS_DAYS)
    const old = loan({ lastDueOn: addDays(last, -1) })
    const goesOn = loan({ lastDueOn: null, paymentsLeft: null })
    expect(finishedLately([loan({ paymentsLeft: 1 }), goesOn, old], TODAY)).toEqual([])
    expect(finishedLately([loan({ lastDueOn: last })], TODAY)).toHaveLength(1)
  })
})
