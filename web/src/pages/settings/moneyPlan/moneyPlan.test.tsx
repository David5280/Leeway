// Your money plan in Settings: the choice of card plan, with a way on to the
// comparison; the starter safety fund and its share; and the goals amount and
// essentials beside them.

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fakeServer,
  renderSignedIn,
  sentence,
  settings,
  settingsHandlers,
  settingsWith,
} from '../../../test/fake'
import { offerView } from '../../../test/emergency'
import { laptop, orderOf } from '../../../test/goalOrder'
import { CardPaymentsSection, CushionSection, GoalsSection } from './MoneyPlan'

afterEach(() => vi.unstubAllGlobals())

describe('Card payments', () => {
  it('keeps only the choice of plan, says what it does and opens the comparison', () => {
    fakeServer(settingsHandlers())
    renderSignedIn(<CardPaymentsSection />)
    const plans = within(screen.getByRole('group', { name: 'How to pay your cards' }))
    expect(plans.getByRole('button', { name: 'Split with savings' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(
      screen.getByText(/safety fund is full, 50% of spare money goes to it/),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Compare the plans' })).toHaveAttribute(
      'href',
      '/plan/cards',
    )
    // The figures and the payoff order live on Paying off your cards.
    expect(screen.queryByRole('group', { name: 'Extra goes first to' })).toBeNull()
  })

  it('saves another plan', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<CardPaymentsSection />)
    const plans = within(screen.getByRole('group', { name: 'How to pay your cards' }))
    await userEvent.setup().click(plans.getByRole('button', { name: 'Pay statements in full' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { cardPlan: 'statement' } },
      ]),
    )
  })
})

describe('Starter safety fund', () => {
  it('saves a new amount, and only one that changed', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<CushionSection />)
    const field = screen.getByRole('textbox', { name: 'Starter safety fund' })
    const save = screen.getByRole('button', { name: 'Save' })
    expect(field).toHaveValue('1000')
    expect(save).toBeDisabled()
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, '2500')
    await user.click(save)
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { starterCushionCents: 250_000 } },
      ]),
    )
  })

  it('keeps Save off for an amount it would refuse, and says why once the field is left', async () => {
    fakeServer(settingsHandlers())
    renderSignedIn(<CushionSection />)
    const field = screen.getByRole('textbox', { name: 'Starter safety fund' })
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, '200000{Enter}')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('Use an amount from $0 to $100,000.')
  })

  it('shares what is free while it fills, saved once the slider is let go', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<CushionSection />)
    const slider = screen.getByRole('slider', { name: /goes to your safety fund/ })
    expect(screen.getByText('50% to your safety fund, 50% to cards')).toBeInTheDocument()
    fireEvent.change(slider, { target: { value: '30' } })
    expect(screen.getByText('30% to your safety fund, 70% to cards')).toBeInTheDocument()
    expect(server.actions('update_settings')).toEqual([])
    fireEvent.pointerUp(slider)
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { cushionSharePercent: 30 } },
      ]),
    )
    // Let go again at the same place: nothing new to save.
    fireEvent.keyUp(slider)
    fireEvent.blur(slider)
    expect(server.actions('update_settings')).toHaveLength(1)
  })

  it('saves when the browser takes the drag away, as a scroll can on a phone', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<CushionSection />)
    const slider = screen.getByRole('slider', { name: /goes to your safety fund/ })
    fireEvent.change(slider, { target: { value: '70' } })
    fireEvent.lostPointerCapture(slider)
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { cushionSharePercent: 70 } },
      ]),
    )
  })

  it('has no share to set without a safety fund', () => {
    const none = settingsWith({ savingsPlan: { ...settings.savingsPlan, starterCushionCents: 0 } })
    fakeServer(settingsHandlers(none))
    renderSignedIn(<CushionSection />, { settings: none })
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    expect(screen.getByText(/every spare dollar goes to cards/)).toBeInTheDocument()
  })
})

describe('Goals and essentials', () => {
  it('shows what goes to goals each month and the essentials, each with a way to change it', async () => {
    fakeServer({
      ...settingsHandlers(),
      get_goal_order: () => orderOf([laptop]),
      get_emergency_fund: () => offerView(),
    })
    renderSignedIn(<GoalsSection />)
    expect(
      await screen.findByText(sentence(/Your \$500 a month goes to the top goal/)),
    ).toBeInTheDocument()
    expect(screen.getByText(/What Rent and Groceries cost/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change essentials' })).toBeInTheDocument()
  })

  it('leaves essentials out while there is nothing to size a fund by', async () => {
    fakeServer({
      ...settingsHandlers(),
      get_goal_order: () => orderOf([laptop]),
      get_emergency_fund: () => null,
    })
    renderSignedIn(<GoalsSection />)
    expect(await screen.findByText(sentence(/goes to the top goal/))).toBeInTheDocument()
    expect(screen.queryByText(/essentials size/)).not.toBeInTheDocument()
  })
})
