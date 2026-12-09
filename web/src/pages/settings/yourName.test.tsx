// The Your name section: the owner's own name saved, changed or taken out,
// and other ways apps wrote it removed one by one. Every name is made up.

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { SETTINGS_KEY } from '../../api/settings'
import { withoutName, withYourName } from '../../lib/yourNames'
import { fakeServer, renderSignedIn, settingsHandlers, settingsWith } from '../../test/fake'
import { YourNameSection } from './YourName'

const field = () => screen.getByRole('textbox', { name: 'Your full name' })
const jane = settingsWith({ yourNames: ['Jane Doe', 'J Doe'] })

describe('Your name', () => {
  it('saves a name typed into an empty field', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<YourNameSection />)
    expect(field()).toHaveValue('')
    const user = userEvent.setup()
    await user.type(field(), 'Jane Doe')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([{ yourNames: ['Jane Doe'] }]),
    )
  })

  it('changes the name, keeping the other ways apps write it, and removes one of those', async () => {
    const server = fakeServer(settingsHandlers(jane))
    renderSignedIn(<YourNameSection />, { settings: jane })
    expect(field()).toHaveValue('Jane Doe')
    const user = userEvent.setup()
    await user.clear(field())
    await user.type(field(), 'Jane Q Doe')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(screen.getByRole('button', { name: 'Remove J Doe' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { yourNames: ['Jane Q Doe', 'J Doe'] },
        { yourNames: ['Jane Q Doe'] },
      ]),
    )
    expect(screen.queryByRole('list', { name: 'Other ways apps write your name' })).toBeNull()
  })

  it('shows a name saved elsewhere, such as from This was me', async () => {
    fakeServer(settingsHandlers())
    const { client } = renderSignedIn(<YourNameSection />)
    client.setQueryData(SETTINGS_KEY, jane)
    await waitFor(() => expect(field()).toHaveValue('Jane Doe'))
    expect(screen.getByRole('list', { name: 'Other ways apps write your name' })).toHaveTextContent(
      'J Doe',
    )
  })
})

describe('withYourName', () => {
  it('sets the first name, and an empty one takes it out', () => {
    expect(withYourName([], '  Jane Doe ')).toEqual(['Jane Doe'])
    expect(withYourName(['Jane Doe', 'J Doe'], 'Jane Q Doe')).toEqual(['Jane Q Doe', 'J Doe'])
    expect(withYourName(['Jane Doe', 'J Doe'], '  ')).toEqual(['J Doe'])
    expect(withoutName(['Jane Doe', 'J Doe'], 1)).toEqual(['Jane Doe'])
  })
})
