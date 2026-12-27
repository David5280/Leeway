import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HORIZON } from '../../lib/look'
import {
  failing,
  fakeServer,
  renderSignedIn,
  settingsHandlers,
  settingsWith,
} from '../../test/fake'
import { leaveTrial, TrialFoot } from './TrialFoot'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const harbor = settingsWith({ appearance: { theme: 'harbor', accent: 'pink' } })
const wear = () => screen.queryByRole('button', { name: 'Make this my Leeway' })

/** The foot on a page of the trial, with where it leaves to when it does. */
function renderFoot(route = '/horizon/plan/cards?id=1#gone', settings = harbor) {
  const left = vi.spyOn(leaveTrial, 'to').mockImplementation(() => {})
  renderSignedIn(<TrialFoot />, { settings, route })
  return left
}

describe('the foot of a page being tried', () => {
  it('leads to the same page as it is now, outside the trial', () => {
    fakeServer({})
    renderFoot()
    expect(screen.getByRole('link', { name: 'Open the current page' })).toHaveAttribute(
      'href',
      '/plan/cards?id=1#gone',
    )
  })

  it('makes the new look the owner’s own, as designed, and goes on at the page’s own address', async () => {
    const saved = settingsHandlers(harbor)
    let answer!: () => void
    const server = fakeServer({
      ...saved,
      update_settings: async (patch) => {
        await new Promise<void>((resolve) => (answer = resolve))
        return saved.update_settings!(patch)
      },
    })
    const left = renderFoot()
    await userEvent.click(wear()!)
    // Leaving would cut the save short, so the page stays until it is through.
    expect(wear()).toBeDisabled()
    expect(left).not.toHaveBeenCalled()
    answer()
    await waitFor(() => expect(left).toHaveBeenCalledWith('/plan/cards?id=1#gone'))
    expect(server.actions('update_settings')).toEqual([{ appearance: HORIZON }])
    expect(wear()).toBeNull()
  })

  it('says when that did not save, and keeps offering it', async () => {
    fakeServer({}, { '/api/actions/update_settings': failing('The server is busy') })
    const left = renderFoot()
    await userEvent.click(wear()!)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That didn’t save. The server is busy',
    )
    expect(wear()).toBeInTheDocument()
    expect(left).not.toHaveBeenCalled()
  })

  it('sends an old link to the trial on, once the look is theirs', () => {
    fakeServer({})
    const left = renderFoot('/horizon', settingsWith({ appearance: { theme: 'horizon' } }))
    expect(left).toHaveBeenCalledWith('/')
  })

  it.each(['/plan', '/horizon/chat'])('is not there on %s', (route) => {
    fakeServer({})
    renderFoot(route)
    expect(wear()).toBeNull()
  })
})
