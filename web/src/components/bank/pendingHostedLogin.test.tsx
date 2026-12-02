// The hosted sign-in kept on this device, and picking it up when iOS closed
// the Home Screen app while the owner was in Safari.

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isAppleHomeScreenApp } from '../../lib/homeScreenApp'
import {
  forgetHostedLogin,
  keepHostedLogin,
  keptHostedLogin,
  ResumeHostedLogin,
} from './pendingHostedLogin'

vi.mock('../../lib/homeScreenApp', () => ({ isAppleHomeScreenApp: vi.fn(() => true) }))

const login = { token: 'repair-token', hostedUrl: 'https://hosted.example/x', connectionId: null }

beforeEach(() => vi.mocked(isAppleHomeScreenApp).mockReturnValue(true))
afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

describe('the kept hosted sign-in', () => {
  it('is kept, read back and forgotten', () => {
    expect(keptHostedLogin()).toBeNull()
    keepHostedLogin(login)
    expect(keptHostedLogin()).toMatchObject(login)
    forgetHostedLogin()
    expect(keptHostedLogin()).toBeNull()
  })

  it('is no longer offered once the hosted page has run out', () => {
    vi.useFakeTimers()
    keepHostedLogin(login)
    vi.advanceTimersByTime(29 * 60 * 1000)
    expect(keptHostedLogin()).not.toBeNull()
    vi.advanceTimersByTime(2 * 60 * 1000)
    expect(keptHostedLogin()).toBeNull()
  })

  it('reads as nothing kept when storage holds something unreadable', () => {
    localStorage.setItem('leeway.hostedLogin', '{not json')
    expect(keptHostedLogin()).toBeNull()
  })
})

describe('picking it up when the app starts', () => {
  function start() {
    render(
      <MemoryRouter initialEntries={['/']}>
        <ResumeHostedLogin />
        <Routes>
          <Route path="/" element={<p>Home</p>} />
          <Route path="/plaid/return" element={<Link to="/banks">Picking up</Link>} />
          <Route path="/banks" element={<p>Banks</p>} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('goes to the page that picks it up', async () => {
    keepHostedLogin(login)
    start()
    expect(await screen.findByText('Picking up')).toBeVisible()
  })

  it('only on start, so the owner can go elsewhere while it is kept', async () => {
    keepHostedLogin(login)
    start()
    await userEvent.click(await screen.findByRole('link', { name: 'Picking up' }))
    expect(await screen.findByText('Banks')).toBeVisible()
    expect(keptHostedLogin()).not.toBeNull()
  })

  it('stays put with nothing kept, or outside the Home Screen app', () => {
    start()
    expect(screen.getByText('Home')).toBeVisible()
    keepHostedLogin(login)
    vi.mocked(isAppleHomeScreenApp).mockReturnValue(false)
    start()
    expect(screen.getAllByText('Home')).toHaveLength(2)
  })
})
