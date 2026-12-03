// The Budgeting section: the budget period and pending transactions.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeServer, renderSignedIn, settingsHandlers } from '../../test/fake'
import { BudgetingSection } from './Budgeting'

afterEach(() => vi.unstubAllGlobals())

describe('Budgeting', () => {
  it('switches the budget period kind', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<BudgetingSection />)
    const period = within(screen.getByRole('group', { name: 'Budget period' }))
    await userEvent.setup().click(period.getByRole('button', { name: 'Weekly' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { period: { kind: 'weekly', weekStartsOn: 1 } },
      ]),
    )
    expect(await screen.findByRole('combobox', { name: 'Week starts on' })).toHaveValue('1')
  })

  it('does not save when the current period kind is picked again', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<BudgetingSection />)
    const period = within(screen.getByRole('group', { name: 'Budget period' }))
    await userEvent.setup().click(period.getByRole('button', { name: 'Monthly' }))
    expect(server.actions('update_settings')).toEqual([])
  })

  it('saves the day a month starts', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<BudgetingSection />)
    await userEvent
      .setup()
      .selectOptions(screen.getByRole('combobox', { name: 'Month starts on day' }), '15')
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { period: { kind: 'monthly', startDay: 15 } },
      ]),
    )
  })

  it('turns counting pending transactions off', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<BudgetingSection />)
    const pending = screen.getByRole('switch', { name: 'Count pending transactions' })
    expect(pending).toHaveAttribute('aria-checked', 'true')
    await userEvent.setup().click(pending)
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([{ includePending: false }]),
    )
    expect(pending).toHaveAttribute('aria-checked', 'false')
  })
})
