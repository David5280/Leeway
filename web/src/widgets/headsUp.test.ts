// The order Heads up lists things in: problems first, then what is only
// worth knowing. Every name and amount is made up.

import { describe, expect, it } from 'vitest'
import type { AccountAlert } from '../api/client'
import { headsUpItems } from './headsUp'

/** An alert on one account, a warning unless said otherwise. */
const alert = (fields: Partial<AccountAlert>): AccountAlert => ({
  kind: 'low_balance',
  severity: 'warning',
  accountId: 'chk',
  accountName: 'Everyday',
  amountCents: 2_000,
  count: 1,
  date: null,
  message: 'Everyday is down to $20.',
  summary: 'Everyday is down to $20.',
  ...fields,
})

describe('headsUpItems', () => {
  it('puts the spending money first among budgets, and a budget gone over before a yearly charge that has not come yet', () => {
    const items = headsUpItems({
      accountAlerts: [
        alert({}),
        alert({ kind: 'renewal', severity: 'info', message: 'Acme Club is likely due again.' }),
      ],
      connections: [],
      limitWarning: { level: 'short', message: 'It runs out around Nov 22.', pushBody: '' },
      budget: {
        alerts: [{ categoryId: 'food', level: 'over', message: 'Food is $58 over its budget.' }],
        totals: { uncategorizedCount: 1, uncategorizedCents: 900 },
      },
      money: () => '$9',
    })
    expect(items.map((item) => item.text)).toEqual([
      'Everyday is down to $20.',
      'It runs out around Nov 22.',
      'Food is $58 over its budget.',
      'Acme Club is likely due again.',
      '1 transaction ($9) needs a category.',
    ])
  })
})
