import { describe, expect, it } from 'vitest'
import { yearlyShare } from '../src/domain/horizon/usualPace.js'

const USUAL_DAYS = [{ start: '2026-08-20', end: '2026-11-20' }]
const club = { billId: null, amountCents: 120_000, cadence: 'year' as const, dueDate: '2027-06-01' }

describe('yearlyShare', () => {
  it('spreads what comes round over the months between', () => {
    const quarterly = { ...club, amountCents: 30_000, cadence: 'quarter' as const }
    expect(yearlyShare([club], USUAL_DAYS)).toBe(10_000)
    // Last due Mar 1 by its next date, so not in the usual days either.
    expect(yearlyShare([club, quarterly], USUAL_DAYS)).toBe(20_000)
  })

  it('leaves out what a tracked bill counts, and what landed in the usual days', () => {
    expect(yearlyShare([{ ...club, billId: 'bill-1' }], USUAL_DAYS)).toBe(0)
    expect(yearlyShare([{ ...club, dueDate: '2027-08-20' }], USUAL_DAYS)).toBe(0)
    // The day after the last usual one.
    expect(yearlyShare([{ ...club, dueDate: '2027-11-20' }], USUAL_DAYS)).toBe(10_000)
  })
})
