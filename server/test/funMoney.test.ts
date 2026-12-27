// Which single purchases their owner could have passed on, by the bank's code.

import { describe, expect, it } from 'vitest'
import { isChoice } from '../src/domain/funMoney.js'

describe('isChoice', () => {
  it.each([
    'MEDICAL_VETERINARY_SERVICES',
    'GOVERNMENT_AND_NON_PROFIT_GOVERNMENT_DEPARTMENTS_AND_AGENCIES',
    'HOME_IMPROVEMENT_REPAIR_AND_MAINTENANCE',
    'GENERAL_SERVICES_AUTOMOTIVE',
  ])('takes %s for a cost nobody chooses', (code) => {
    expect(isChoice(code)).toBe(false)
  })

  it.each([
    'GENERAL_MERCHANDISE_PET_SUPPLIES',
    'GOVERNMENT_AND_NON_PROFIT_DONATIONS',
    'HOME_IMPROVEMENT_FURNITURE',
    null,
  ])('takes %s for a choice', (code) => {
    expect(isChoice(code)).toBe(true)
  })
})
