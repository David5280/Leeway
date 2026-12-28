import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { account, failing, fakeServer, renderSignedIn } from '../../test/fake'
import { AccountNote } from './AccountNote'

afterEach(() => vi.unstubAllGlobals())

const IRA = account({ id: 'ira', name: 'Acme IRA' })
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const words = () => screen.getByRole('textbox', { name: 'A few words about it' })

describe('AccountNote', () => {
  it('asks where the money came from, and keeps what is said', async () => {
    const server = fakeServer({ update_account: () => IRA })
    renderSignedIn(<AccountNote account={IRA} />)
    await press('Say where this money came from')
    expect(words()).toHaveFocus()
    await userEvent.type(words(), '  My old 401(k) ')
    await press('Save')
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull())
    expect(server.actions('update_account')).toEqual([{ id: 'ira', note: 'My old 401(k)' }])
  })

  it('changes it, or takes it off when nothing is left', async () => {
    const server = fakeServer({ update_account: () => IRA })
    renderSignedIn(<AccountNote account={{ ...IRA, note: 'My old 401(k)' }} />)
    expect(screen.getByText(/My old 401\(k\)/)).toBeVisible()
    await press('Change')
    await userEvent.clear(words())
    await press('Save')
    await waitFor(() =>
      expect(server.actions('update_account')).toEqual([{ id: 'ira', note: null }]),
    )
  })

  it('keeps the words when they cannot be saved, and lets go on Cancel', async () => {
    fakeServer({}, { '/api/actions/update_account': failing('Not now.') })
    renderSignedIn(<AccountNote account={IRA} />)
    await press('Say where this money came from')
    await userEvent.type(words(), 'Oak plan')
    await press('Save')
    expect(await screen.findByText('Not now.')).toBeVisible()
    expect(words()).toHaveValue('Oak plan')
    await press('Cancel')
    expect(screen.queryByRole('form')).toBeNull()
  })
})
