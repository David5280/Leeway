// Reconnecting a bank Leeway already has: Plaid's update mode, which repairs a
// login or shares more accounts without a new Plaid login.

import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { failing, fakeServer, holdRequest, renderSignedIn } from '../../test/fake'
import { isAppleHomeScreenApp } from '../../lib/homeScreenApp'
import { plaid, plaidExits, plaidSucceeds, resetPlaid } from '../../test/plaid'
import { ReconnectButton } from './ReconnectButton'

vi.mock('react-plaid-link', async () => (await import('../../test/plaid')).plaidLinkMock)
vi.mock('../../lib/homeScreenApp', () => ({ isAppleHomeScreenApp: vi.fn(() => false) }))

afterEach(() => vi.unstubAllGlobals())
beforeEach(() => {
  resetPlaid()
  vi.mocked(isAppleHomeScreenApp).mockReturnValue(false)
})

const connectionId = '5f0c2a8e-1b7d-4c5e-9a3f-2d6b8e4c1a70'
const synced = {
  connectionId,
  institutionName: 'Chase',
  added: 12,
  modified: 0,
  removed: 0,
  error: null,
}

/** The owner switching back to the app. */
const visibleAgain = () => {
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('ReconnectButton', () => {
  it('repairs a login in update mode, and never links a new bank', async () => {
    const server = fakeServer({
      create_link_token: () => ({ linkToken: 'repair-token' }),
      bank_reconnected: () => synced,
    })
    const onDone = vi.fn()
    renderSignedIn(
      <ReconnectButton connectionId={connectionId} label="Fix login" onDone={onDone} />,
    )
    const button = screen.getByRole('button', { name: 'Fix login' })
    await userEvent.setup().click(button)

    await waitFor(() => expect(plaid.open).toHaveBeenCalledTimes(1))
    expect(server.actions('create_link_token')).toEqual([{ connectionId }])
    expect(plaid.options?.token).toBe('repair-token')
    // The button waits while Plaid's window is open.
    expect(button).toBeDisabled()

    plaidSucceeds('public-abc')
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(server.actions('bank_reconnected')).toEqual([{ connectionId }])
    expect(server.actions('link_bank')).toEqual([])
    expect(screen.getByRole('button', { name: 'Fix login' })).toBeEnabled()
  })

  it('asks Plaid to let the owner choose accounts when reconnecting a healthy bank', async () => {
    const server = fakeServer({
      create_link_token: () => ({ linkToken: 'update-token' }),
      bank_reconnected: () => synced,
    })
    renderSignedIn(<ReconnectButton connectionId={connectionId} chooseAccounts />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reconnect' }))
    await waitFor(() => expect(plaid.open).toHaveBeenCalled())
    expect(server.actions('create_link_token')).toEqual([{ connectionId, chooseAccounts: true }])
  })

  it('says it is pulling in accounts while it catches up', async () => {
    fakeServer({
      create_link_token: () => ({ linkToken: 'repair-token' }),
      bank_reconnected: () => synced,
    })
    const release = holdRequest('/api/actions/bank_reconnected')
    renderSignedIn(<ReconnectButton connectionId={connectionId} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reconnect' }))
    await waitFor(() => expect(plaid.open).toHaveBeenCalled())

    plaidSucceeds('public-abc')
    expect(await screen.findByRole('button', { name: 'Pulling in your accounts' })).toBeDisabled()
    release()
    expect(await screen.findByRole('button', { name: 'Reconnect' })).toBeEnabled()
  })

  it('does nothing more when the window is closed, and a new try asks for a fresh token', async () => {
    const server = fakeServer({ create_link_token: () => ({ linkToken: 'repair-token' }) })
    const onDone = vi.fn()
    renderSignedIn(<ReconnectButton connectionId={connectionId} onDone={onDone} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Reconnect' }))
    await waitFor(() => expect(plaid.open).toHaveBeenCalled())

    plaidExits()
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeEnabled()
    expect(server.actions('bank_reconnected')).toEqual([])
    expect(onDone).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Reconnect' }))
    await waitFor(() => expect(plaid.open).toHaveBeenCalledTimes(2))
    expect(server.actions('create_link_token')).toHaveLength(2)
  })

  it('treats a finish with no public token like closing the window', async () => {
    const server = fakeServer({ create_link_token: () => ({ linkToken: 'repair-token' }) })
    renderSignedIn(<ReconnectButton connectionId={connectionId} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reconnect' }))
    await waitFor(() => expect(plaid.open).toHaveBeenCalled())
    plaidSucceeds(null)
    await act(() => Promise.resolve())
    expect(server.actions('bank_reconnected')).toEqual([])
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeEnabled()
  })

  it('shows why it could not start, and clears that on a new try', async () => {
    let tries = 0
    fakeServer(
      {},
      {
        '/api/actions/create_link_token': () =>
          ++tries === 1
            ? Response.json(
                { error: 'not_configured', message: 'Bank sync is not set up.' },
                { status: 503 },
              )
            : Response.json({ result: { linkToken: 'repair-token' } }),
      },
    )
    renderSignedIn(<ReconnectButton connectionId={connectionId} />)
    const user = userEvent.setup()
    const button = screen.getByRole('button', { name: 'Reconnect' })
    await user.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('Bank sync is not set up.')
    expect(button).toBeEnabled()

    await user.click(button)
    await waitFor(() => expect(plaid.open).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows why catching up failed and does not report it done', async () => {
    fakeServer(
      { create_link_token: () => ({ linkToken: 'repair-token' }) },
      { '/api/actions/bank_reconnected': failing('The bank did not answer.', 502) },
    )
    const onDone = vi.fn()
    renderSignedIn(<ReconnectButton connectionId={connectionId} onDone={onDone} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reconnect' }))
    await waitFor(() => expect(plaid.open).toHaveBeenCalled())

    plaidSucceeds('public-abc')
    expect(await screen.findByRole('alert')).toHaveTextContent('The bank did not answer.')
    expect(onDone).not.toHaveBeenCalled()
  })

  describe('when the bank sends the owner back to the browser instead', () => {
    /**
     * Opens the window, then comes back to the app with the server answering
     * `state`. A Refresh button re-renders the button's parent, as the page
     * refreshing its data on return does.
     */
    async function backInTheApp(
      state: string,
      hold = false,
      comeBack = visibleAgain,
      homeScreen = false,
    ) {
      vi.mocked(isAppleHomeScreenApp).mockReturnValue(homeScreen)
      const server = fakeServer({
        create_link_token: () => ({ linkToken: 'repair-token' }),
        bank_login_state: () => ({ state }),
      })
      const release = hold ? holdRequest('/api/actions/bank_login_state') : null
      const onDone = vi.fn()
      function Page() {
        const [, setRenders] = useState(0)
        return (
          <>
            <button type="button" onClick={() => setRenders((n) => n + 1)}>
              Refresh
            </button>
            <ReconnectButton connectionId={connectionId} label="Fix login" onDone={onDone} />
          </>
        )
      }
      renderSignedIn(<Page />)
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: 'Fix login' }))
      if (homeScreen)
        await user.click(await screen.findByRole('button', { name: 'Try here anyway' }))
      await waitFor(() => expect(plaid.open).toHaveBeenCalledTimes(1))
      act(comeBack)
      if (!hold) {
        await waitFor(() =>
          expect(server.actions('bank_login_state')).toEqual([{ linkToken: 'repair-token' }]),
        )
      }
      return { server, onDone, user, release }
    }

    it('asks too when the app only regains focus, as iOS may not say it is visible', async () => {
      const { onDone } = await backInTheApp(
        'finished',
        false,
        () => void window.dispatchEvent(new Event('focus')),
        true,
      )
      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    })

    it('leaves focus alone elsewhere, where Plaid closing its pop-up also brings it', async () => {
      fakeServer({
        create_link_token: () => ({ linkToken: 'repair-token' }),
        bank_login_state: () => ({ state: 'resumed' }),
      })
      renderSignedIn(<ReconnectButton connectionId={connectionId} label="Fix login" />)
      await userEvent.setup().click(screen.getByRole('button', { name: 'Fix login' }))
      await waitFor(() => expect(plaid.open).toHaveBeenCalledTimes(1))
      act(() => void window.dispatchEvent(new Event('focus')))
      expect(screen.getByRole('button', { name: 'Fix login' })).toBeDisabled()
    })

    it('asks afresh after the app was put away mid-question', async () => {
      const { server, onDone, release } = await backInTheApp('finished', true)
      act(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
        visibleAgain()
        Reflect.deleteProperty(document, 'visibilityState')
        visibleAgain()
      })
      release!()
      // Both questions went out; the window still closes only once.
      await waitFor(() => expect(server.actions('bank_login_state')).toHaveLength(2))
      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    })

    it('asks once and finishes once when coming back fires several events', async () => {
      const { server, onDone } = await backInTheApp(
        'finished',
        false,
        () => {
          visibleAgain()
          window.dispatchEvent(new Event('focus'))
          window.dispatchEvent(new Event('pageshow'))
        },
        true,
      )
      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
      expect(server.actions('bank_login_state')).toHaveLength(1)
    })

    it('closes the blank window once the sign-in was saved there', async () => {
      const { server, onDone } = await backInTheApp('finished')
      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
      expect(screen.getByRole('button', { name: 'Fix login' })).toBeEnabled()
      // The return page already saved the repair; this window does not save it again.
      expect(server.actions('bank_reconnected')).toEqual([])
    })

    it('closes it without calling it done once the return page took it over', async () => {
      const { onDone } = await backInTheApp('resumed')
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fix login' })).toBeEnabled())
      expect(onDone).not.toHaveBeenCalled()
    })

    it('keeps the window open while its sign-in is still under way here', async () => {
      const { onDone } = await backInTheApp('waiting')
      expect(onDone).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Fix login' })).toBeDisabled()
    })

    it('still closes when the page re-renders before the answer comes', async () => {
      const { onDone, user, release } = await backInTheApp('finished', true)
      await user.click(screen.getByRole('button', { name: 'Refresh' }))
      release!()
      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    })
  })

  describe("on an iPhone's Home Screen app", () => {
    function start(more: Parameters<typeof fakeServer>[0] = {}) {
      vi.mocked(isAppleHomeScreenApp).mockReturnValue(true)
      fakeServer({ create_link_token: () => ({ linkToken: 'repair-token' }), ...more })
      renderSignedIn(<ReconnectButton connectionId={connectionId} label="Fix login" />)
      return userEvent.setup()
    }

    it('says to reconnect in Safari before opening a window the bank could not hand back to', async () => {
      const user = start()
      await user.click(screen.getByRole('button', { name: 'Fix login' }))
      expect(await screen.findByRole('region', { name: 'Do this in Safari' })).toBeVisible()
      expect(plaid.open).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'Try here anyway' }))
      await waitFor(() => expect(plaid.open).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('region', { name: 'Do this in Safari' })).toBeNull()
    })

    it("copies Leeway's address to open in Safari", async () => {
      const user = start()
      const writeText = vi.spyOn(navigator.clipboard, 'writeText')
      await user.click(screen.getByRole('button', { name: 'Fix login' }))
      await user.click(await screen.findByRole('button', { name: 'Copy Leeway’s address' }))
      expect(writeText).toHaveBeenCalledWith(window.location.origin)
      expect(screen.getByRole('button', { name: 'Copied' })).toBeVisible()
    })

    it('shows the address to copy by hand when the clipboard says no', async () => {
      const user = start()
      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'))
      await user.click(screen.getByRole('button', { name: 'Fix login' }))
      await user.click(await screen.findByRole('button', { name: 'Copy Leeway’s address' }))
      expect(screen.getByRole('button', { name: 'Copy Leeway’s address' })).toBeVisible()
      expect(screen.getByText(window.location.origin)).toBeVisible()
    })

    it('closes once the sign-in was started over somewhere else', async () => {
      const user = start({ bank_login_state: () => ({ state: 'gone' }) })
      await user.click(screen.getByRole('button', { name: 'Fix login' }))
      await screen.findByRole('region', { name: 'Do this in Safari' })
      act(visibleAgain)
      await waitFor(() =>
        expect(screen.queryByRole('region', { name: 'Do this in Safari' })).toBeNull(),
      )
      expect(screen.getByRole('button', { name: 'Fix login' })).toBeEnabled()
    })

    it('lets the owner back out, freeing the button', async () => {
      const user = start()
      await user.click(screen.getByRole('button', { name: 'Fix login' }))
      await user.click(await screen.findByRole('button', { name: 'Not now' }))
      expect(screen.getByRole('button', { name: 'Fix login' })).toBeEnabled()
      expect(plaid.open).not.toHaveBeenCalled()
    })
  })
})
