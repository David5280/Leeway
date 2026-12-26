import { describe, expect, it } from 'vitest'
import { account } from '../../test/fake'
import { holdingGroups } from './holdings'

const ACCOUNTS = [
  account({ id: 'checking', name: 'Checking', subtype: 'checking', balanceCents: 300_000 }),
  account({ id: 'savings', name: 'Savings', subtype: 'savings', balanceCents: 500_000 }),
  account({ id: 'plan', name: '401(k)', type: 'investment', subtype: '401k', balanceCents: 900 }),
  account({ id: 'home', name: 'Cabin', type: 'property', subtype: 'home', balanceCents: 8_000 }),
  account({ id: 'card', name: 'Card', type: 'credit', balanceCents: 40_000 }),
]

const shape = (accounts: Parameters<typeof holdingGroups>[0]) =>
  holdingGroups(accounts).map(({ title, cents, holdings }) => [
    title,
    cents,
    holdings.map((one) => one.id),
  ])

describe('holdingGroups', () => {
  it('sorts every account by what its money is for, biggest first', () => {
    expect(shape(ACCOUNTS)).toEqual([
      ['Cash', 800_000, ['savings', 'checking']],
      ['Growing', 900, ['plan']],
      ['Things', 8_000, ['home']],
      ['Owed', 40_000, ['card']],
    ])
  })

  it('puts a balance past zero on the side it falls', () => {
    const overdrawn = account({ id: 'over', name: 'Checking', balanceCents: -2_000 })
    const overpaid = account({ id: 'paid', name: 'Card', type: 'credit', balanceCents: -3_000 })
    expect(shape([overdrawn, overpaid])).toEqual([
      ['Cash', 3_000, ['paid']],
      ['Owed', 2_000, ['over']],
    ])
  })

  it('counts the owner’s share, and nothing empty, unknown or hidden', () => {
    const [, , , home] = ACCOUNTS
    const empty = account({ id: 'empty', name: 'Empty', balanceCents: 0 })
    const unknown = account({ id: 'unknown', name: 'Unknown', balanceCents: null })
    const hidden = account({ id: 'hidden', name: 'Hidden', hidden: true })
    expect(shape([{ ...home!, ownedPercent: 25 }, empty, unknown, hidden])).toEqual([
      ['Things', 2_000, ['home']],
    ])
  })
})
