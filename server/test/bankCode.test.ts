// Reading the bank's own code for a transaction.

import { describe, expect, it } from 'vitest'
import { bankCodeOf, isUnder } from '../src/domain/bankCode.js'

describe('bankCodeOf', () => {
  it('takes the finer code, then the broad one, and nothing without either', () => {
    const broad = { providerCategoryPrimary: 'TRAVEL' }
    expect(bankCodeOf({ ...broad, providerCategoryDetailed: 'TRAVEL_FLIGHTS' })).toBe(
      'TRAVEL_FLIGHTS',
    )
    expect(bankCodeOf({ ...broad, providerCategoryDetailed: null })).toBe('TRAVEL')
    expect(bankCodeOf({ providerCategoryPrimary: null })).toBe('')
  })
})

describe('isUnder', () => {
  it.each([
    ['TRAVEL', 'TRAVEL', true],
    ['TRAVEL_FLIGHTS', 'TRAVEL', true],
    ['TRAVELLING', 'TRAVEL', false],
    ['TRAVEL', 'TRAVEL_FLIGHTS', false],
    ['', 'TRAVEL', false],
  ])('%j under %s is %s', (code, broad, under) => {
    expect(isUnder(code, broad)).toBe(under)
  })
})
