// The bank sign-in on the app added to an iPhone's Home Screen: Plaid's
// hosted page opened in Safari, and its result picked up on return
// (HostedSignIn.tsx), for reconnecting a bank and for adding one.

import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isAppleHomeScreenApp } from '../../lib/homeScreenApp'
import { fakeServer, failing, renderSignedIn } from '../../test/fake'
import { plaid, resetPlaid } from '../../test/plaid'
import { AddBank } from './AddBank'
import { keepHostedLogin, keptHostedLogin } from './pendingHostedLogin'
import { ReconnectButton } from './ReconnectButton'

vi.mock('react-plaid-link', async () => (await import('../../test/plaid')).plaidLinkMock)
vi.mock('../../lib/homeScreenApp', () => ({ isAppleHomeScreenApp: vi.fn(() => true) }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})
beforeEach(() => {
  resetPlaid()
  vi.mocked(isAppleHomeScreenApp).mockReturnValue(true)
})

const connectionId = '5f0c2a8e-1b7d-4c5e-9a3f-2d6b8e4c1a70'
const hostedUrl = 'https://hosted.plaid.example/link/repair-token'
const pageLink = { name: 'Open bank sign-in' }
const link = {
  publicToken: 'public-abc',
  institution: { id: 'ins_56', name: 'Chase' },
  accounts: [{ name: 'Total Checking', mask: '1234' }],
}
const synced = {
  connectionId,
  institutionName: 'Chase',
  added: 3,
  modified: 0,
  removed: 0,
  error: null,
}

/** The owner switching back to the app. */
const backInTheApp = () => act(() => document.dispatchEvent(new Event('visibilitychange')))

/** Answers each question in turn (the last repeats), after "still going" for the one asked as the page opens. */
function inTurn(answers: unknown[]) {
  const all = [{ status: 'waiting' }, ...answers]
  let asked = 0
  return () => all[Math.min(asked++, all.length - 1)]
}

/** Starts a reconnect on the Home Screen app, the server answering about the hosted page in turn. */
function reconnect(answers: unknown[], more: Parameters<typeof fakeServer>[0] = {}) {
  const server = fakeServer({
    create_link_token: () => ({ linkToken: 'repair-token', hostedLinkUrl: hostedUrl }),
    hosted_bank_login: inTurn(answers),
    bank_reconnected: () => synced,
    ...more,
  })
  const onDone = vi.fn()
  renderSignedIn(<ReconnectButton connectionId={connectionId} label="Fix login" onDone={onDone} />)
  return { server, onDone, user: userEvent.setup() }
}

/** Taps Fix login, then the link to Plaid's page. */
async function openPage(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Fix login' }))
  await user.click(await screen.findByRole('link', pageLink))
}

describe('reconnecting on the Home Screen app', () => {
  it("asks for Plaid's hosted page and offers it instead of Plaid's window", async () => {
    const { server, user } = reconnect([{ status: 'waiting' }])
    await user.click(screen.getByRole('button', { name: 'Fix login' }))

    const page = await screen.findByRole('link', pageLink)
    expect(page).toHaveAttribute('href', hostedUrl)
    expect(page).toHaveAttribute('target', '_blank')
    expect(server.actions('create_link_token')).toEqual([{ connectionId, hosted: true }])
    expect(plaid.open).not.toHaveBeenCalled()
    // Nothing to ask Plaid about before the page was opened.
    backInTheApp()
    expect(server.actions('hosted_bank_login')).toEqual([])
  })

  it('saves the reconnect when the owner comes back from a finished sign-in', async () => {
    const { server, onDone, user } = reconnect([{ status: 'linked', link }])
    await openPage(user)
    expect(screen.getByRole('region', { name: 'Finish signing in' })).toBeVisible()
    backInTheApp()

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(server.actions('hosted_bank_login')).toEqual([
      { linkToken: 'repair-token' },
      { linkToken: 'repair-token' },
    ])
    expect(server.actions('bank_reconnected')).toEqual([{ connectionId }])
    expect(server.actions('link_bank')).toEqual([])
    expect(screen.queryByRole('region', { name: 'Finish signing in' })).toBeNull()
  })

  it('keeps the sign-in on this device while it is open, and forgets it once saved', async () => {
    const { onDone, user } = reconnect([{ status: 'linked', link }])
    await openPage(user)
    expect(keptHostedLogin()).toMatchObject({ token: 'repair-token', hostedUrl, connectionId })
    backInTheApp()
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(keptHostedLogin()).toBeNull()
  })

  it('saves a reconnect Plaid finished without a new token too', async () => {
    const { server, onDone, user } = reconnect([{ status: 'reconnected' }])
    await openPage(user)
    backInTheApp()
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(server.actions('bank_reconnected')).toEqual([{ connectionId }])
  })

  it('keeps asking every few seconds while the app is on screen', async () => {
    // Faked before the page opens, so the timer that asks is a fake one too.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server, onDone } = reconnect([{ status: 'waiting' }, { status: 'linked', link }])
    await openPage(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    // Asked once as the page opens, then on the timer.
    expect(server.actions('hosted_bank_login')).toHaveLength(1)
    for (const asked of [2, 3]) {
      await act(() => vi.advanceTimersByTimeAsync(3000))
      expect(server.actions('hosted_bank_login')).toHaveLength(asked)
    }
    vi.useRealTimers()
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    // Nothing more is asked once it is saved.
    expect(server.actions('hosted_bank_login')).toHaveLength(3)
  })

  it('stops the timed asks after ten minutes, but still asks on coming back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server } = reconnect([{ status: 'waiting' }])
    await openPage(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    await act(() => vi.advanceTimersByTimeAsync(10 * 60 * 1000))
    const asked = server.actions('hosted_bank_login').length
    expect(asked).toBe(201)
    await act(() => vi.advanceTimersByTimeAsync(60 * 1000))
    expect(server.actions('hosted_bank_login')).toHaveLength(asked)
    backInTheApp()
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(server.actions('hosted_bank_login')).toHaveLength(asked + 1)
  })

  it('asks at once for a sign-in iOS cut off, without opening the page again', async () => {
    keepHostedLogin({ token: 'repair-token', hostedUrl, connectionId })
    const server = fakeServer({
      hosted_bank_login: () => ({ status: 'linked', link }),
      bank_reconnected: () => synced,
    })
    const onDone = vi.fn()
    renderSignedIn(
      <ReconnectButton
        connectionId={connectionId}
        resume={{ token: 'repair-token', hostedUrl }}
        onDone={onDone}
      />,
    )
    expect(screen.getByRole('region', { name: 'Finish signing in' })).toBeVisible()
    backInTheApp()
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(server.actions('bank_reconnected')).toEqual([{ connectionId }])
  })

  it('asks again after a failed check', async () => {
    let tries = 0
    const { server, onDone, user } = reconnect([], {
      hosted_bank_login: () => {
        tries += 1
        if (tries === 2) throw new Error('down')
        return tries === 1 ? { status: 'waiting' } : { status: 'linked', link }
      },
    })
    await openPage(user)
    backInTheApp()
    await waitFor(() => expect(server.actions('hosted_bank_login')).toHaveLength(2))
    backInTheApp()
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  })

  it.each(['exited', 'gone'])('closes without saving when the sign-in was %s', async (status) => {
    const { server, onDone, user } = reconnect([{ status }])
    await openPage(user)
    backInTheApp()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Fix login' })).toBeEnabled())
    expect(server.actions('bank_reconnected')).toEqual([])
    expect(onDone).not.toHaveBeenCalled()
    expect(keptHostedLogin()).toBeNull()
  })

  it('closes and shows what changed when the sign-in was already saved', async () => {
    const { server, onDone, user } = reconnect([{ status: 'saved' }])
    await openPage(user)
    backInTheApp()
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(server.actions('bank_reconnected')).toEqual([])
  })

  it('lets the owner back out, freeing the button and asking nothing more', async () => {
    const { server, user } = reconnect([{ status: 'waiting' }])
    await openPage(user)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Fix login' })).toBeEnabled()
    expect(keptHostedLogin()).toBeNull()
    const asked = server.actions('hosted_bank_login').length
    backInTheApp()
    expect(server.actions('hosted_bank_login')).toHaveLength(asked)
  })

  it("falls back to Plaid's window when Plaid gave no hosted page", async () => {
    const { user } = reconnect([], {
      create_link_token: () => ({ linkToken: 'repair-token', hostedLinkUrl: null }),
    })
    await user.click(screen.getByRole('button', { name: 'Fix login' }))
    await waitFor(() => expect(plaid.open).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('link', pageLink)).toBeNull()
  })

  it('shows why the repair failed after a finished sign-in', async () => {
    const { onDone, user } = reconnect([{ status: 'linked', link }], {})
    vi.stubGlobal('fetch', wrapRoute('/api/actions/bank_reconnected', failing('No answer.', 502)))
    await openPage(user)
    backInTheApp()
    expect(await screen.findByText('No answer.')).toBeVisible()
    expect(onDone).not.toHaveBeenCalled()
  })
})

describe('adding a bank on the Home Screen app', () => {
  it('saves the bank and accounts the hosted page linked', async () => {
    const server = fakeServer({
      create_link_token: () => ({ linkToken: 'link-token-1', hostedLinkUrl: hostedUrl }),
      hosted_bank_login: inTurn([{ status: 'linked', link }]),
      link_bank: () => ({
        connectionId,
        institutionName: 'Chase',
        possibleDuplicateOf: null,
        sync: synced,
      }),
    })
    const onDone = vi.fn()
    renderSignedIn(<AddBank connections={[]} onDone={onDone} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Connect a bank' }))
    await user.click(await screen.findByRole('link', pageLink))
    expect(server.actions('create_link_token')).toEqual([{ hosted: true }])
    backInTheApp()

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(server.actions('link_bank')).toEqual([{ ...link, allowSecondLogin: false }])
    expect(plaid.open).not.toHaveBeenCalled()
  })
})

describe('adding a bank on the Home Screen app, closed early', () => {
  it('saves nothing when the hosted page was closed without finishing', async () => {
    const server = fakeServer({
      create_link_token: () => ({ linkToken: 'link-token-1', hostedLinkUrl: hostedUrl }),
      hosted_bank_login: inTurn([{ status: 'exited' }]),
    })
    renderSignedIn(<AddBank connections={[]} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Connect a bank' }))
    await user.click(await screen.findByRole('link', pageLink))
    expect(keptHostedLogin()).toMatchObject({ token: 'link-token-1', connectionId: null })
    backInTheApp()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Connect a bank' })).toBeEnabled(),
    )
    expect(server.actions('link_bank')).toEqual([])
  })
})

/** The current fake fetch, with one path answered by `route` instead. */
function wrapRoute(path: string, route: () => Response): typeof fetch {
  const reply = globalThis.fetch
  return (async (requested: string, init?: RequestInit) =>
    requested === path ? route() : reply(requested, init)) as typeof fetch
}
