import { describe, expect, it } from 'vitest'
import {
  dueAmountCents,
  dueBefore,
  hasEnded,
  scheduleOf,
  type BillInput,
} from '../src/domain/bills.js'

const TODAY = '2026-11-17'

/** A stored bill: rent due on the 1st, matched by "landlord", with no payment yet. */
function bill(
  fields: Partial<BillInput> & { lastPaidDate?: string | null; trackedOn?: string } = {},
) {
  return {
    id: 'bill-1',
    name: 'Rent',
    kind: 'bill' as const,
    amountCents: 150000,
    cadence: 'month' as const,
    anchorDate: '2026-01-01',
    matchPattern: 'landlord',
    categoryId: null,
    autopay: false,
    lastDueOn: null,
    averageCents: null,
    financing: null,
    learnedAverageCents: null,
    reads: 'bank_text' as const,
    accountId: null,
    trackedOn: '2026-01-01',
    markedPaidOn: null,
    lastPaidCents: fields.lastPaidDate ? 150000 : null,
    lastPaidDate: null,
    ...fields,
  }
}

describe('scheduleOf', () => {
  it('keeps a bill it cannot see payments for open past its due date', () => {
    const rent = scheduleOf(bill({ matchPattern: null }), TODAY)
    expect(rent).toMatchObject({ nextDueDate: '2026-11-01', daysUntilDue: -16, status: 'overdue' })
  })

  it('takes due dates from before a bill with no pattern was tracked as paid', () => {
    const rent = scheduleOf(bill({ matchPattern: null, trackedOn: '2026-11-10' }), TODAY)
    expect(rent).toMatchObject({ nextDueDate: '2026-12-01', daysUntilDue: 14, status: 'upcoming' })
  })

  it('still flags a due date that falls on the day a bill with no pattern was tracked', () => {
    const rent = scheduleOf(bill({ matchPattern: null, trackedOn: '2026-11-01' }), TODAY)
    expect(rent.status).toBe('overdue')
  })

  it('closes a bill with no pattern once a payment counts toward it', () => {
    const rent = scheduleOf(bill({ matchPattern: null, lastPaidDate: '2026-11-03' }), TODAY)
    expect(rent).toMatchObject({ nextDueDate: '2026-12-01', status: 'paid' })
  })

  it('shows a bill as paid when this cycle was paid and the next is not close', () => {
    const rent = scheduleOf(bill({ lastPaidDate: '2026-10-30' }), TODAY)
    expect(rent).toMatchObject({ nextDueDate: '2026-12-01', status: 'paid' })
  })

  it('flags the latest due date as overdue when no payment matched it', () => {
    const rent = scheduleOf(bill({ lastPaidDate: '2026-10-01' }), TODAY)
    expect(rent).toMatchObject({ nextDueDate: '2026-11-01', daysUntilDue: -16, status: 'overdue' })
  })

  it('calls an autopay bill overdue only when its payments stopped showing', () => {
    const failed = scheduleOf(bill({ autopay: true, lastPaidDate: '2026-10-01' }), TODAY)
    expect(failed).toMatchObject({ nextDueDate: '2026-11-01', status: 'overdue' })
    // Unseen for longer, or never seen: paid some way Leeway does not see.
    for (const lastPaidDate of ['2026-09-01', null]) {
      const rent = scheduleOf(bill({ autopay: true, lastPaidDate }), TODAY)
      expect(rent).toMatchObject({ nextDueDate: '2026-12-01', status: 'upcoming' })
    }
  })

  it('holds an autopay bill just due until its payment shows, for five days at most', () => {
    const power = (anchorDate: string, change: Parameters<typeof bill>[0] = {}) =>
      scheduleOf(bill({ autopay: true, anchorDate, trackedOn: '2026-10-01', ...change }), TODAY)
    expect(power('2026-10-12')).toMatchObject({
      ...{ nextDueDate: '2026-11-12', daysUntilDue: -5, status: 'on_its_way' },
    })
    expect(power('2026-10-11').nextDueDate).toBe('2026-12-11')
    expect(power('2026-10-12', { lastPaidDate: '2026-11-13' })).toMatchObject({
      ...{ nextDueDate: '2026-12-12', status: 'paid' },
    })
    // Due before Leeway knew of it, or with nothing to see its payment by.
    expect(power('2026-10-12', { trackedOn: '2026-11-13' }).nextDueDate).toBe('2026-12-12')
    const unseen = { matchPattern: null, categoryId: null }
    expect(power('2026-10-12', unseen).nextDueDate).toBe('2026-12-12')
  })

  it('marks a bill due within a week as due soon', () => {
    const phone = scheduleOf(bill({ anchorDate: '2026-01-20', lastPaidDate: '2026-10-19' }), TODAY)
    expect(phone).toMatchObject({ nextDueDate: '2026-11-20', daysUntilDue: 3, status: 'due_soon' })
  })

  it('moves on to the following due date after an early payment', () => {
    const phone = scheduleOf(bill({ anchorDate: '2026-01-20', lastPaidDate: '2026-11-14' }), TODAY)
    expect(phone).toMatchObject({ nextDueDate: '2026-12-20', status: 'paid' })
  })

  it('does not let one payment cover two weekly due dates', () => {
    const lessons = scheduleOf(
      bill({ cadence: 'week', anchorDate: '2026-11-03', lastPaidDate: '2026-11-10' }),
      TODAY,
    )
    // Due the 10th (paid) and the 17th (today, not paid yet).
    expect(lessons).toMatchObject({
      nextDueDate: '2026-11-17',
      daysUntilDue: 0,
      status: 'due_soon',
    })
  })

  it('waits for a first due date still in the future', () => {
    const gym = scheduleOf(bill({ anchorDate: '2027-01-15' }), TODAY)
    expect(gym).toMatchObject({ nextDueDate: '2027-01-15', daysUntilDue: 59, status: 'upcoming' })
  })

  it('spreads the amount over a month to compare cadences', () => {
    expect(scheduleOf(bill({ cadence: 'year', amountCents: 12000 }), TODAY).monthlyCents).toBe(1000)
    expect(scheduleOf(bill({ cadence: 'week', amountCents: 1000 }), TODAY).monthlyCents).toBe(4348)
  })
})

describe('dueBefore', () => {
  it('lists every unpaid due date up to a day, starting with an overdue one', () => {
    const lessons = scheduleOf(
      bill({ cadence: 'week', anchorDate: '2026-11-03', lastPaidDate: '2026-11-03' }),
      TODAY,
    )
    expect(lessons.status).toBe('overdue')
    expect(dueBefore(lessons, '2026-12-01')).toEqual(['2026-11-10', '2026-11-17', '2026-11-24'])
  })

  it('leaves out the end day itself, and is empty when nothing is due before it', () => {
    const rent = scheduleOf(bill({ lastPaidDate: '2026-10-30' }), TODAY)
    expect(dueBefore(rent, '2026-12-01')).toEqual([])
    expect(dueBefore(rent, '2026-12-02')).toEqual(['2026-12-01'])
  })
})

describe('a bill that ends', () => {
  const loan = (fields: Parameters<typeof bill>[0] = {}) =>
    scheduleOf(bill({ name: 'Car loan', lastDueOn: '2027-02-01', ...fields }), TODAY)

  it('counts the payments left, and none for one that goes on', () => {
    expect(loan({ lastPaidDate: '2026-11-01' }).paymentsLeft).toBe(3)
    expect(scheduleOf(bill(), TODAY).paymentsLeft).toBeNull()
  })

  it('counts an overdue payment among the ones left', () => {
    expect(loan()).toMatchObject({ status: 'overdue', paymentsLeft: 4 })
  })

  it('takes a last day between two due dates as the one before it', () => {
    expect(loan({ lastPaidDate: '2026-11-01', lastDueOn: '2027-01-31' }).paymentsLeft).toBe(2)
  })

  it('is due no more after its last payment', () => {
    const paid = loan({ lastPaidDate: '2026-11-01' })
    expect(dueBefore(paid, '2027-06-01')).toEqual(['2026-12-01', '2027-01-01', '2027-02-01'])
  })

  it('has ended once its last payment is in, and not while that one is owed', () => {
    const last = { lastDueOn: '2026-11-01' }
    expect(hasEnded(loan(last))).toBe(false)
    expect(hasEnded(loan({ ...last, lastPaidDate: '2026-10-30' }))).toBe(true)
  })
})

describe('dueAmountCents', () => {
  const on = (dueDate: string, fields: Partial<BillInput> & { learnedAverageCents?: number }) =>
    dueAmountCents(bill({ amountCents: 30_000, ...fields }), dueDate, TODAY)

  it('takes a seasonal bill at its latest amount for a season, then at its average', () => {
    const heating = { averageCents: 18_000 }
    expect(on('2026-12-01', heating)).toBe(30_000)
    expect(on('2027-02-15', heating)).toBe(30_000)
    expect(on('2027-02-16', heating)).toBe(18_000)
    expect(on('2027-11-01', { learnedAverageCents: 20_000 })).toBe(20_000)
  })

  it('takes a steady bill at its amount however far ahead', () => {
    expect(on('2027-11-01', {})).toBe(30_000)
  })
})
