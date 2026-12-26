// The bills by size: each bill's share of all the bills and subscriptions a
// month, the biggest first, and the two biggest named.

import { describe, expect, it } from 'vitest'
import type { Bills } from '../../api/client'
import { bill } from '../../test/planning'
import { billParts, biggestWords, SUBSCRIPTIONS_KEY } from './billShares'

const RENT = bill({ name: 'Rent', amountCents: 150_000, anchorDate: '2026-12-01' })
const PHONE = bill({ name: 'Phone', amountCents: 6_000, anchorDate: '2026-11-20' })
const STREAMING = bill({
  name: 'Streaming',
  kind: 'subscription',
  amountCents: 4_000,
  anchorDate: '2026-12-05',
})

const totals = (bills: Bills['bills'], subscriptionsMonthlyCents = 0): Bills => ({
  bills,
  monthlyCents: bills.reduce((sum, one) => sum + one.monthlyCents, 0),
  subscriptionsMonthlyCents,
  ended: [],
  cardPayments: [],
})

describe('billParts', () => {
  it('lists each bill biggest first, then the subscriptions as one, as shares of the total', () => {
    const parts = billParts(totals([PHONE, STREAMING, RENT], 4_000))
    expect(parts.map((part) => [part.label, part.cents, part.part])).toEqual([
      ['Rent', 150_000, 0.9375],
      ['Phone', 6_000, 0.0375],
      ['Subscriptions', 4_000, 0.025],
    ])
    expect(parts.at(-1)!.key).toBe(SUBSCRIPTIONS_KEY)
    // Each bill its own color.
    expect(new Set(parts.map((part) => part.color)).size).toBe(3)
  })

  it('leaves out subscriptions when there are none, and draws nothing without a total', () => {
    expect(billParts(totals([RENT, PHONE])).map((part) => part.label)).toEqual(['Rent', 'Phone'])
    expect(billParts(totals([]))).toEqual([])
  })
})

describe('biggestWords', () => {
  it('names the two biggest and what they come to', () => {
    expect(biggestWords(billParts(totals([PHONE, STREAMING, RENT], 4_000)))).toBe(
      'Rent and Phone are 98% of it.',
    )
  })

  it('says nothing with fewer than two', () => {
    expect(biggestWords(billParts(totals([RENT])))).toBeNull()
  })
})
