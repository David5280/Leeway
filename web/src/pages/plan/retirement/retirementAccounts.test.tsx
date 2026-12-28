// What is put away for retirement today, first on Retirement in both looks.

import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WhatYouHave } from '../../../horizon/retirement/WhatYouHave'
import { account, fakeServer, renderSignedIn } from '../../../test/fake'
import { holding, investmentsOf } from '../../../test/investments'
import { RetirementAccounts } from './RetirementAccounts'

afterEach(() => vi.unstubAllGlobals())

const retirement = (id: string, name: string, balanceCents: number, fields = {}) =>
  account({ id, name, balanceCents, kind: 'retirement', type: 'investment', ...fields })

const ACCOUNTS = [
  retirement('small', 'Old Plan', 50_000),
  retirement('big', 'Acme IRA', 400_000),
  retirement('hidden', 'Hidden IRA', 900_000, { hidden: true }),
  account({ id: 'cash', name: 'Checking', balanceCents: 200_000 }),
]
const HELD = investmentsOf('big', {
  holdings: [
    holding('total', {
      ...{ name: 'Acme Trust - Acme Total Fund USD', valueCents: 300_000, gainCents: 50_000 },
    }),
    holding('bnd', { name: 'Bond Fund', valueCents: 100_000, gainCents: -5_000, ticker: null }),
    holding('core', { name: 'Money Fund', valueCents: 0, gainCents: null }),
  ],
})

function serve(accounts = ACCOUNTS, held = [HELD]) {
  return fakeServer({
    list_accounts: () => accounts,
    get_investments: () => ({ accounts: held, totals: null }),
  })
}

describe('RetirementAccounts', () => {
  it('leads with each account, its balance and what it holds, the biggest first', async () => {
    serve()
    renderSignedIn(<RetirementAccounts />)
    const big = await screen.findByRole('region', { name: 'Acme IRA' })
    expect(big).toHaveTextContent('Balance today$4,000')
    expect(within(big).getByRole('link')).toHaveAttribute('href', '/accounts/big')
    await waitFor(() => expect(big.querySelectorAll('.list-row')).toHaveLength(3))
    expect(big.querySelector('.list-row')).toHaveTextContent(
      'Acme Total FundTOTAL · 75% of this account$3,000+$500',
    )
    expect(screen.getAllByRole('region').map((one) => one.getAttribute('aria-label'))).toEqual([
      ...['Acme IRA', 'Old Plan'],
    ])
    expect(screen.getByRole('region', { name: 'Old Plan' })).toHaveTextContent('$500')
  })

  it('is not there without one', async () => {
    const server = serve([])
    renderSignedIn(<RetirementAccounts />)
    await expect.poll(() => server.actions('list_accounts')).toHaveLength(1)
    expect(screen.queryByRole('region')).toBeNull()
  })
})

describe('WhatYouHave', () => {
  it('leads with all of it, then each account and what it holds', async () => {
    serve()
    renderSignedIn(<WhatYouHave />)
    const have = await screen.findByRole('region', { name: 'You have for retirement' })
    expect(have).toHaveTextContent('You have for retirement$4,500')
    const rows = await within(have).findAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Acme Total Fund$3,000TOTAL · 75% of this account · up $500',
      'Bond Fund$1,00025% of this account · down $50',
      'Money Fund$0CORE · <1% of this account',
    ])
    expect(
      within(have)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/accounts/big', '/accounts/small'])
    expect(have).toHaveTextContent('Old Plan, $500')
  })

  it('shows no share of an account worth nothing', async () => {
    const empty = { ...HELD, valueCents: 0 }
    serve([ACCOUNTS[1]!], [empty])
    renderSignedIn(<WhatYouHave />)
    // The only account's balance is the total already.
    expect(await screen.findByRole('link')).toHaveTextContent(/^Acme IRA$/)
    const [first] = await screen.findAllByRole('listitem')
    expect(first).toHaveTextContent('<1% of this account')
  })

  it('is not there without one', async () => {
    const server = serve([])
    renderSignedIn(<WhatYouHave />)
    await expect.poll(() => server.actions('list_accounts')).toHaveLength(1)
    expect(screen.queryByRole('region')).toBeNull()
  })
})
