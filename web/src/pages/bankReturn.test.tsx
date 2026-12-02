// The page a bank that signs in on its own site sends the owner back to,
// often in the phone's browser rather than the installed app.

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeServer, renderSignedIn } from '../test/fake'
import { plaid, plaidExits, plaidSucceeds, resetPlaid, windowMetadata } from '../test/plaid'
import { keepHostedLogin, keptHostedLogin } from '../components/bank/pendingHostedLogin'
import { BankReturn } from './BankReturn'

vi.mock('react-plaid-link', async () => (await import('../test/plaid')).plaidLinkMock)

const connectionId = '5f0c2a8e-1b7d-4c5e-9a3f-2d6b8e4c1a70'
const RETURNED = '/plaid/return?oauth_state_id=state-123'

beforeEach(resetPlaid)
afterEach(() => {
  window.history.replaceState({}, '', '/')
  localStorage.clear()
})

/** Lands on the page at `address`, as the bank's redirect does, with the server's waiting sign-in. */
function returnTo(address: string, pending: unknown) {
  window.history.replaceState({}, '', address)
  const server = fakeServer({
    resume_bank_login: () => pending,
    list_connections: () => [],
    create_link_token: () => ({ linkToken: 'fresh-token' }),
    bank_reconnected: () => ({ connectionId, added: 0, modified: 0, removed: 0, error: null }),
    link_bank: () => ({ possibleDuplicateOf: null, institutionName: 'Chase' }),
  })
  renderSignedIn(<BankReturn />, { route: address })
  return server
}

describe('BankReturn', () => {
  it("reopens Plaid's window with the same token and the address the bank sent back", async () => {
    const server = returnTo(RETURNED, {
      linkToken: 'repair-token',
      connectionId,
      institutionName: 'Chase',
    })
    expect(
      await screen.findByRole('heading', { name: 'Finishing your Chase sign-in' }),
    ).toBeVisible()
    await waitFor(() => expect(plaid.open).toHaveBeenCalledTimes(1))
    expect(plaid.options).toMatchObject({
      token: 'repair-token',
      receivedRedirectUri: `${window.location.origin}${RETURNED}`,
    })

    plaidSucceeds('public-abc')
    expect(await screen.findByRole('heading', { name: 'Chase is reconnected' })).toBeVisible()
    // Update mode on the login Leeway has: no new token, no new bank, no new Plaid connection.
    expect(server.actions('bank_reconnected')).toEqual([{ connectionId }])
    expect(server.actions('create_link_token')).toEqual([])
    expect(server.actions('link_bank')).toEqual([])
  })

  it('offers to try again when the window closes without finishing', async () => {
    const server = returnTo(RETURNED, {
      linkToken: 'repair-token',
      connectionId,
      institutionName: 'Chase',
    })
    await waitFor(() => expect(plaid.open).toHaveBeenCalledTimes(1))
    plaidExits()
    expect(await screen.findByRole('heading', { name: "The sign-in didn't finish" })).toBeVisible()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(server.actions('create_link_token')).toEqual([{ connectionId }]))
    // A fresh window starts over, so it is not told where the old one returned to.
    await waitFor(() => expect(plaid.options?.token).toBe('fresh-token'))
    expect(plaid.options).not.toHaveProperty('receivedRedirectUri')
  })

  it('finishes linking a new bank', async () => {
    const server = returnTo(RETURNED, {
      linkToken: 'new-token',
      connectionId: null,
      institutionName: null,
    })
    await waitFor(() => expect(plaid.options?.token).toBe('new-token'))
    plaidSucceeds('public-new', windowMetadata({ id: 'ins_3', name: 'Chase' }))
    expect(await screen.findByRole('heading', { name: 'Your bank is connected' })).toBeVisible()
    expect(server.actions('link_bank')).toEqual([
      expect.objectContaining({ publicToken: 'public-new' }),
    ])
  })

  it('says there is nothing to finish when the sign-in already finished or timed out', async () => {
    returnTo(RETURNED, null)
    expect(await screen.findByRole('heading', { name: 'Nothing to finish' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Open Banks' })).toHaveAttribute(
      'href',
      '/settings/banks',
    )
    expect(plaid.open).not.toHaveBeenCalled()
  })

  it('asks the server nothing when opened without a return from a bank', () => {
    const server = returnTo('/plaid/return', { linkToken: 'repair-token', connectionId })
    expect(screen.getByRole('heading', { name: 'Nothing to finish' })).toBeVisible()
    expect(server.actions('resume_bank_login')).toEqual([])
  })

  it('shows why it could not look up the sign-in', async () => {
    window.history.replaceState({}, '', RETURNED)
    fakeServer({})
    renderSignedIn(<BankReturn />, { route: RETURNED })
    expect(await screen.findByText(/No fake for/)).toBeVisible()
  })

  describe("picking up a sign-in on Plaid's hosted page that iOS cut off", () => {
    const hostedUrl = 'https://hosted.plaid.example/link/x'
    const HOSTED = '/plaid/return?hosted'
    const link = {
      publicToken: 'public-abc',
      institution: { id: 'ins_56', name: 'Chase' },
      accounts: [{ name: 'Total Checking', mask: '1234' }],
    }

    function pickUp(kept: { token: string; connectionId: string | null } | null) {
      if (kept) keepHostedLogin({ ...kept, hostedUrl })
      window.history.replaceState({}, '', HOSTED)
      const server = fakeServer({
        hosted_bank_login: () => ({ status: 'linked', link }),
        list_connections: () => [],
        bank_reconnected: () => ({ connectionId, added: 0, modified: 0, removed: 0, error: null }),
        link_bank: () => ({ possibleDuplicateOf: null, institutionName: 'Chase' }),
      })
      renderSignedIn(<BankReturn />, { route: HOSTED })
      return server
    }

    it('finishes a reconnect where it left off, asking nothing of the server first', async () => {
      const server = pickUp({ token: 'repair-token', connectionId })
      expect(screen.getByText('Picking up where you left off in Safari.')).toBeVisible()
      expect(await screen.findByRole('heading', { name: 'Your bank is reconnected' })).toBeVisible()
      expect(server.actions('hosted_bank_login')).toEqual([{ linkToken: 'repair-token' }])
      expect(server.actions('bank_reconnected')).toEqual([{ connectionId }])
      expect(server.actions('resume_bank_login')).toEqual([])
      expect(keptHostedLogin()).toBeNull()
      expect(plaid.open).not.toHaveBeenCalled()
    })

    it('saves a new bank where it left off', async () => {
      const server = pickUp({ token: 'link-token-1', connectionId: null })
      expect(await screen.findByRole('heading', { name: 'Your bank is connected' })).toBeVisible()
      expect(server.actions('link_bank')).toEqual([{ ...link, allowSecondLogin: false }])
    })

    it('says there is nothing to finish when nothing was kept', () => {
      pickUp(null)
      expect(screen.getByRole('heading', { name: 'Nothing to finish' })).toBeVisible()
    })
  })
})
