import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HORIZON } from '../lib/look'
import { paths } from '../routes'
import { failing, fakeServer, renderSignedIn, settingsHandlers, settingsWith } from '../test/fake'
import { Foot } from './Page'

afterEach(() => vi.unstubAllGlobals())

const harbor = settingsWith({ appearance: { theme: 'harbor', accent: 'pink' } })
const wear = () => screen.queryByRole('button', { name: 'Make this my Leeway' })

function renderFoot(settings = harbor) {
  renderSignedIn(<Foot to={paths.plan()} />, { settings })
}

describe('the foot of a new page', () => {
  it('leads to the page it will replace', () => {
    fakeServer({})
    renderFoot()
    expect(screen.getByRole('link', { name: 'Open the current page' })).toHaveAttribute(
      'href',
      paths.plan(),
    )
  })

  it('makes the new pages the owner’s own, as designed, and then has nothing left to say', async () => {
    const server = fakeServer(settingsHandlers(harbor))
    renderFoot()
    await userEvent.click(wear()!)
    expect(server.actions('update_settings')).toEqual([{ appearance: HORIZON }])
    await waitFor(() => expect(wear()).toBeNull())
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('says when that did not save, and keeps offering it', async () => {
    fakeServer({}, { '/api/actions/update_settings': failing('The server is busy') })
    renderFoot()
    await userEvent.click(wear()!)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That didn’t save. The server is busy',
    )
    expect(wear()).toBeInTheDocument()
  })
})
