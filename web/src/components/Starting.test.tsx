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
})
