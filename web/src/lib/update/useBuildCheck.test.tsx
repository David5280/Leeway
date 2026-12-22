// The update check wired to a real browser page: it asks the server's own
// build address, reloads for a newer build when the app is shown again, waits
// for a change of screen while the owner is busy, and does nothing when off.

import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHECK_GAP_MS } from './buildCheck'
import { holdReload } from './pageBusy'
import { useBuildCheck } from './useBuildCheck'

const reload = vi.fn()
const fetchVersion = vi.fn<typeof fetch>()

/** The server now answers with this build id, or with this whole answer. */
function serveBuild(build: unknown, status = 200) {
  fetchVersion.mockImplementation(async () => Response.json({ build }, { status }))
}

const inRouter = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>

/** The app open with the check running, its first ask answered. */
async function openApp(enabled = true) {
  const app = renderHook(
    () => {
      useBuildCheck(enabled)
      return useNavigate()
    },
    { wrapper: inRouter },
  )
  await act(async () => {})
  return app
}

/** The owner comes back to the app after long enough for another ask. */
async function showAgain(state: DocumentVisibilityState = 'visible') {
  vi.setSystemTime(Date.now() + CHECK_GAP_MS)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubGlobal('fetch', fetchVersion)
  vi.stubGlobal('location', { ...window.location, reload })
  serveBuild('one')
})

afterEach(() => {
  holdReload('test', false)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  reload.mockReset()
  fetchVersion.mockReset()
})

describe('useBuildCheck', () => {
  it('asks for the running build past every cache', async () => {
    await openApp()
    expect(fetchVersion).toHaveBeenCalledExactlyOnceWith('/api/version', { cache: 'no-store' })
    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads when the app is shown again after a deploy, never while it is hidden', async () => {
    await openApp()
    serveBuild('two')
    await showAgain('hidden')
    expect(reload).not.toHaveBeenCalled()
    await showAgain()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('waits for the next change of screen while the owner is busy', async () => {
    const { result } = await openApp()
    serveBuild('two')
    holdReload('test', true)
    await showAgain()
    expect(reload).not.toHaveBeenCalled()
    holdReload('test', false)
    act(() => void result.current('/plan'))
    expect(reload).toHaveBeenCalledOnce()
  })

  it.each([
    ['fails', 'two', 500],
    ['names no build', undefined, 200],
    ['names something other than a build', 2, 200],
  ])('stays as it is when the answer %s', async (_name, build, status) => {
    await openApp()
    serveBuild(build, status)
    await showAgain()
    expect(fetchVersion).toHaveBeenCalledTimes(2)
    expect(reload).not.toHaveBeenCalled()
  })

  it('stops asking once the app closes, and never asks when off', async () => {
    const { unmount } = await openApp()
    unmount()
    await showAgain()
    expect(fetchVersion).toHaveBeenCalledOnce()

    await openApp(false)
    await showAgain()
    expect(fetchVersion).toHaveBeenCalledOnce()
  })
})
