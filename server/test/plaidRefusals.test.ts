// Which consent a Link token asks for after Plaid refuses one (plaidRefusals.ts):
// a refusal naming a product drops only it, one naming none steps down the
// ladder, and anything else is not a consent refusal at all.

import { describe, expect, it } from 'vitest'
import { consentAfter, CONSENTED_PRODUCTS } from '../src/bank/plaidRefusals.js'
import { BankError } from '../src/bank/provider.js'

const refusal = (code: string, detail: string) => new BankError('Refused', false, code, detail)
const notEnabled = refusal('INVALID_PRODUCT', 'client is not authorized (INVALID_PRODUCT)')

describe('consentAfter', () => {
  it('drops only the product a bank says it does not offer', () => {
    const error = refusal('INVALID_FIELD', 'Update mode: liabilities not supported by Acme Bank')
    expect(consentAfter(CONSENTED_PRODUCTS, error)).toEqual(['investments'])
  })

  it('tries every product, then each alone, then none, when Plaid names none', () => {
    const steps: (string[] | null)[] = []
    let consent: string[] | null = CONSENTED_PRODUCTS
    while (consent) {
      consent = consentAfter(consent, notEnabled)
      steps.push(consent)
    }
    expect(steps).toEqual([['liabilities'], ['investments'], [], null])
  })

  it('is no consent refusal when nothing is asked for or the error is another', () => {
    expect(consentAfter([], notEnabled)).toBeNull()
    expect(consentAfter(CONSENTED_PRODUCTS, refusal('INTERNAL_SERVER_ERROR', 'down'))).toBeNull()
    // Not supported, but not about a product this asks consent for.
    const other = refusal('INVALID_FIELD', 'redirect_uri not supported')
    expect(consentAfter(CONSENTED_PRODUCTS, other)).toBeNull()
  })
})
