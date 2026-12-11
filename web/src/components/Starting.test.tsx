import { screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { fakeServer, holdRequest, renderPlain, settings, status } from '../test/fake'
import { STARTING_WHEEL } from './Starting'

afterEach(() => vi.unstubAllGlobals())

const owner = { email: 'owner@example.com', name: null, onboarded: true }

/** Every address the app has asked for, held back or not. */
function recordRequests() {
  const asked: string[] = []
  const reply = globalThis.fetch
  vi.stubGlobal('fetch', (requested: string, init?: RequestInit) => {
    asked.push(requested)
    return reply(requested, init)
  })
  return asked
}

describe('starting the app', () => {
  it('shows one large wheel through every check, never a new one', async () => {
    fakeServer(
      { get_settings: () => settings },
      {
        '/api/status': () => Response.json(status),
        '/api/auth/me': () => Response.json({ owner }),
      },
    )
    const releaseSession = holdRequest('/api/auth/me')
    const releaseSettings = holdRequest('/api/actions/get_settings')
    const asked = recordRequests()
    const { container } = renderPlain(<App />)

    // Waiting on the session: the wheel is large, with its words beneath.
    await waitFor(() => expect(asked).toContain('/api/auth/me'))
    const loading = await screen.findByRole('status')
    expect(loading).toHaveTextContent('Loading Leeway')
    const wheel = container.querySelector('.helm')
    expect(wheel?.querySelector('svg')).toHaveAttribute('width', String(STARTING_WHEEL))

    // Waiting on the settings next: still that very wheel, not a smaller new one.
    releaseSession()
    await waitFor(() => expect(asked).toContain('/api/actions/get_settings'))
    expect(container.querySelector('.helm')).toBe(wheel)

    releaseSettings()
    await waitFor(() => expect(screen.queryByText('Loading Leeway')).not.toBeInTheDocument())
  })

  it('keeps that wheel over the first page until its data is in, then shows it whole', async () => {
    fakeServer(
      { get_settings: () => settings },
      {
        '/api/status': () => Response.json(status),
        '/api/auth/me': () => Response.json({ owner }),
      },
    )
    const releaseBudget = holdRequest('/api/actions/get_budget')
    const asked = recordRequests()
    const { container } = renderPlain(<App />)

    // Home is built beneath the wheel, its cards out of sight, the same wheel still up.
    await waitFor(() => expect(asked).toContain('/api/actions/get_budget'))
    const wheel = container.querySelector('.starting .helm')
    expect(wheel).not.toBeNull()
    const page = container.querySelector('.page')
    expect(page).toHaveAttribute('aria-busy', 'true')
    expect(container.querySelector('.page-wheel')).not.toBeNull()

    releaseBudget()
    await waitFor(() => expect(screen.queryByText('Loading Leeway')).not.toBeInTheDocument())
    expect(page).not.toHaveAttribute('aria-busy')
    expect(container.querySelector('.page-wheel')).toBeNull()
  })

  it('lets go of the wheel as soon as the sign-in shows', async () => {
    fakeServer(
      {},
      {
        '/api/status': () => Response.json(status),
        '/api/auth/me': () => Response.json({ error: 'Sign in' }, { status: 401 }),
      },
    )
    renderPlain(<App />)
    await screen.findByRole('button', { name: /sign in/i })
    expect(screen.queryByText('Loading Leeway')).not.toBeInTheDocument()
  })
})
