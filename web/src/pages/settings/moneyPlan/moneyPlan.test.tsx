// Your money plan in Settings: the card plans compared with the owner's own
// cards, picked by their tiles; the payoff order; the starter cushion and its
// share; and the goals amount and essentials beside them.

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
import { moneyPlan } from '../../../test/moneyPlan'
import type { PlanOption } from './planText'
import { CardPaymentsSection, CushionSection, GoalsSection } from './MoneyPlan'

afterEach(() => vi.unstubAllGlobals())

type Card = PlanOption['outlook']['debts'][number]

const planServer = (plan: unknown = moneyPlan(), start = settings) =>
  fakeServer({ ...settingsHandlers(start), get_money_plan: () => plan })

/** The plan tiles, once the plans have loaded. */
const tiles = async () =>
  within(await screen.findByRole('group', { name: 'How to pay your cards' }))

describe('Card payments', () => {
  it('compares the three plans, with the chosen one marked and its figures up top', async () => {
    planServer()
    renderSignedIn(<CardPaymentsSection />)
    const fastest = (await tiles()).getByRole('button', { name: /^Fastest/ })
    expect(fastest).toHaveAttribute('aria-pressed', 'true')
    expect(fastest).toHaveTextContent('Aug 2027')
    expect(fastest).toHaveTextContent('8 months, $310 interest')
    expect((await tiles()).getByRole('button', { name: /^Minimums/ })).toHaveTextContent(
      '4 years, $1,510 interest',
    )
    const strip = within(screen.getByRole('group', { name: 'Your plan this paycheck' }))
    expect(strip.getByText('$1,455')).toBeInTheDocument()
    expect(strip.getByText('$1,200')).toBeInTheDocument()
    // When each card is clear under the chosen plan.
    const cards = within(screen.getByRole('list', { name: 'Your cards under Fastest' }))
    expect(cards.getByText('Paid off May 2027')).toBeInTheDocument()
    expect(cards.getByText(sentence('$100 interest'))).toBeInTheDocument()
  })

  it('warns in amber when this paycheck cannot pay the statements in full', async () => {
    planServer()
    renderSignedIn(<CardPaymentsSection />)
    const full = (await tiles()).getByRole('button', { name: /^Pay in full/ })
    expect(full).toHaveClass('short')
    expect(full).toHaveTextContent(
      'Your statements come to $2,000, and this paycheck can put $1,182 toward them.',
    )
    expect((await tiles()).getByRole('button', { name: /^Fastest/ })).not.toHaveClass('short')
  })

  it('picks a plan by its tile, and the figures follow it', async () => {
    const server = planServer()
    renderSignedIn(<CardPaymentsSection />)
    await userEvent.setup().click((await tiles()).getByRole('button', { name: /^Minimums/ }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { cardPlan: 'minimums' } },
      ]),
    )
    expect((await tiles()).getByRole('button', { name: /^Minimums/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('list', { name: 'Your cards under Minimums' })).toBeInTheDocument()
  })

  it('leaves the card list out when there are no cards to pay down', async () => {
    const plan = moneyPlan()
    for (const option of plan.options) option.outlook = { ...option.outlook, months: 0, debts: [] }
    planServer(plan)
    renderSignedIn(<CardPaymentsSection />)
    expect((await tiles()).getAllByText('No card debt')).toHaveLength(3)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('says when a card is never paid off at the chosen plan', async () => {
    const plan = moneyPlan()
    const fastest = plan.options[2]!
    const [acme, beta] = fastest.outlook.debts as [Card, Card]
    fastest.outlook = {
      ...fastest.outlook,
      debts: [acme, { ...beta, months: null, paidOffDate: null }],
    }
    planServer(plan)
    renderSignedIn(<CardPaymentsSection />)
    const cards = within(await screen.findByRole('list', { name: 'Your cards under Fastest' }))
    expect(cards.getByText('Not paid off')).toBeInTheDocument()
  })

  it('offers the plans as a plain switch until Leeway knows the pay schedule', async () => {
    const server = planServer(null)
    renderSignedIn(<CardPaymentsSection />)
    expect(await screen.findByText(/Once Leeway knows your pay schedule/)).toBeInTheDocument()
    const plans = within(screen.getByRole('group', { name: 'How to pay your cards' }))
    await userEvent.setup().click(plans.getByRole('button', { name: 'Pay in full' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { cardPlan: 'statement' } },
      ]),
    )
  })

  it('says why the plans could not be compared', async () => {
    fakeServer(settingsHandlers())
    renderSignedIn(<CardPaymentsSection />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No fake for /api/actions/get_money_plan',
    )
  })

  it('saves which card extra goes to first, and says what it means', async () => {
    const server = planServer()
    renderSignedIn(<CardPaymentsSection />)
    expect(screen.getByText(/costs the least interest/)).toBeInTheDocument()
    const order = within(screen.getByRole('group', { name: 'Extra goes first to' }))
    await userEvent.setup().click(order.getByRole('button', { name: 'Smallest balance' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { payoffOrder: 'balance' } },
      ]),
    )
    expect(screen.getByText(/a card is cleared sooner/)).toBeInTheDocument()
  })
})

describe('Starter cushion', () => {
  it('saves a new amount, and only one that changed', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<CushionSection />)
    const field = screen.getByRole('textbox', { name: 'Starter cushion' })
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
    const field = screen.getByRole('textbox', { name: 'Starter cushion' })
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, '200000{Enter}')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('Use an amount from $0 to $100,000.')
  })

  it('shares what is free while it fills, saved once the slider is let go', async () => {
    const server = fakeServer(settingsHandlers())
    renderSignedIn(<CushionSection />)
    const slider = screen.getByRole('slider', { name: /goes to your cushion/ })
    expect(screen.getByText('50% to your cushion, 50% to cards')).toBeInTheDocument()
    fireEvent.change(slider, { target: { value: '30' } })
    expect(screen.getByText('30% to your cushion, 70% to cards')).toBeInTheDocument()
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
    const slider = screen.getByRole('slider', { name: /goes to your cushion/ })
    fireEvent.change(slider, { target: { value: '70' } })
    fireEvent.lostPointerCapture(slider)
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { cushionSharePercent: 70 } },
      ]),
    )
  })

  it('has no share to set without a cushion', () => {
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
