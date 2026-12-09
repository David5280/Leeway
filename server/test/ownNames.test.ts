// Reading a payment between people against the owner's names: the whole
// name, case, spacing and punctuation aside. Every name is made up.

import { describe, expect, it } from 'vitest'
import { isOwnPayment, nameKey, ownNameKeys } from '../src/domain/ownNames.js'
import type { Movement } from '../src/domain/transfers.js'

/** A Zelle line as a bank writes it. */
const zelle = (name: string, amountCents = -8_760): Movement => ({
  name,
  merchantName: null,
  amountCents,
  providerCategoryPrimary: 'TRANSFER_IN',
  providerCategoryDetailed: 'TRANSFER_IN_TRANSFER_IN_FROM_APPS',
})

describe('nameKey', () => {
  it('sets case, spacing and punctuation aside', () => {
    expect(nameKey('  JANE   Doe. ')).toBe('jane doe')
    expect(nameKey("Jane O'Doe-Smith")).toBe('jane o doe smith')
  })
})

describe('isOwnPayment', () => {
  const keys = ownNameKeys(['Jane Doe', '...'])

  it('matches the whole name only, never a name that is only punctuation', () => {
    expect([...keys]).toEqual(['jane doe'])
    expect(isOwnPayment(zelle('Zelle payment from JANE DOE 12345'), keys, [])).toBe(true)
    expect(isOwnPayment(zelle('Zelle payment to Jane Doe', 5_000), keys, [])).toBe(true)
    expect(isOwnPayment(zelle('Zelle payment from MARY DOE 12345'), keys, [])).toBe(false)
  })

  it('reads nothing into a shop, or with no names given', () => {
    expect(
      isOwnPayment({ ...zelle('Corner Grocer', 4_000), providerCategoryDetailed: null }, keys, []),
    ).toBe(false)
    expect(isOwnPayment(zelle('Zelle payment from JANE DOE 12345'), ownNameKeys([]), [])).toBe(
      false,
    )
  })
})
