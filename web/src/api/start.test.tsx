import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { fakeServer, settings, status } from '../test/fake'
import type { StatusAnswer } from './client'
import { SETTINGS_KEY } from './settings'
import { ME_KEY, readStatus } from './start'

afterEach(() => vi.unstubAllGlobals())

const owner = { email: 'a@b.co', name: null, onboarded: true }

const answering = (session: StatusAnswer['session']) =>
  fakeServer({}, { '/api/status': () => Response.json({ ...status, session }) })

describe('starting', () => {
  it('opens a signed-in owner’s app on the one answer, asking for neither them nor their settings', async () => {
    const server = answering({ owner, settings })
    // An answer counts as fresh for a while, as in the app (main.tsx).
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/settings/appearance']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
    const asked = server.calls.map(({ path }) => path)
    expect(asked[0]).toBe('/api/status')
    expect(asked).not.toContain('/api/auth/me')
    expect(asked).not.toContain('/api/actions/get_settings')
  })

  it('keeps what is known by then, such as a change still being saved', async () => {
    answering({ owner, settings })
    const client = new QueryClient()
    client.setQueryData(SETTINGS_KEY, 'being saved')
    expect(await readStatus(client)).toEqual(status)
    expect(client.getQueryData(SETTINGS_KEY)).toBe('being saved')
    expect(client.getQueryData(ME_KEY)).toEqual({ owner })
  })

  it('knows nobody when nobody is signed in', async () => {
    answering(null)
    const client = new QueryClient()
    await readStatus(client)
    expect(client.getQueryData(ME_KEY)).toBeUndefined()
  })
})
