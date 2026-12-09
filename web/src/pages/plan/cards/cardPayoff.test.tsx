// Paying off your cards (pages/CardPayoff.tsx): the chosen plan's lead with
// what it saves against Minimums only and how that adds up, the plan tiles
// that pick it, each card's timeline against Minimums only, and the payoff
// order. The fixture's Cards and a safety fund clears both cards in 8 months.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { moneyPlan } from '../../../test/moneyPlan'
import { planServer, renderPlanning } from '../../../test/planning'
import { failing, settingsHandlers } from '../../../test/fake'
import { paths } from '../../../routes'
import type { MoneyPlan, PlanOption } from './planText'

type Debt = PlanOption['outlook']['debts'][number]

/** The fixture, with Minimums only taking 30 months for Acme Card and 48 for Beta Card. */
function slowMinimums(): MoneyPlan {
  const plan = moneyPlan()
  const minimums = plan.options[0]!
  const [acme, beta] = minimums.outlook.debts as [Debt, Debt]
  minimums.outlook = {
    ...minimums.outlook,
    debts: [
      { ...acme, months: 30, paidOffDate: '2029-05-02' },
      { ...beta, months: 48, paidOffDate: '2030-11-02' },
    ],
  }
  return plan
}

/** A year of card interest: nothing for ten months, then $90 and $120 (the running month). */
function interestPaid(monthlyInterestCents = 8_500) {
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: `${i < 1 ? 2025 : 2026}-${String(((i + 11) % 12) + 1).padStart(2, '0')}-01`,
    cents: 0,
  }))
  months[10]!.cents = 9_000
  months[11]!.cents = 12_000
  return {
    cards: [],
    monthlyInterestCents,
    missingApr: 0,
    paid: { months, totalCents: 21_000 },
  }
}

function show(plan: MoneyPlan | null = slowMinimums(), interest?: ReturnType<typeof interestPaid>) {
  const server = planServer({
    ...settingsHandlers(),
    get_money_plan: () => plan,
    ...(interest && { get_card_interest: () => interest }),
  })
  renderPlanning(paths.cardPayoff())
  return { server, user: userEvent.setup() }
}

const lead = () => screen.findByRole('region', { name: 'Your card plan' })
const tiles = async () =>
  within(await screen.findByRole('group', { name: 'How to pay your cards' }))
const timeline = () => screen.getByRole('region', { name: 'When each card is clear' })

describe('Paying off your cards', () => {
  it('leads with the chosen plan, when the cards clear and what it saves', async () => {
    show()
    const card = await lead()
    expect(card).toHaveTextContent('Cards and a safety fund')
    expect(card).toHaveTextContent('Every card clear byAug 2027')
    expect(card).toHaveTextContent(
      '8 months, $310 interest. That is $1,200 less interest than Minimums only.',
    )
    const strip = within(within(card).getByRole('group', { name: 'Your plan this paycheck' }))
    expect(strip.getByText('$1,455')).toBeInTheDocument()
    expect(strip.getAllByText('$591')).toHaveLength(2)
    expect(card).toHaveTextContent(/Dates assume your pay, bills and budgets stay as they are/)
    // A section of Plan, lit among its others.
    expect(screen.getByRole('link', { name: 'Cards', current: 'page' })).toHaveAttribute(
      'href',
      '/plan/cards',
    )
  })

  it('opens every debt, loans included, under Wealth', async () => {
    show()
    const every = await screen.findByRole('region', { name: 'Every debt' })
    expect(within(every).getByRole('link', { name: /All your debts/ })).toHaveAttribute(
      'href',
      '/wealth/debts',
    )
  })

  it('shows how the interest saved adds up, card by card', async () => {
    const { user } = show()
    await user.click(within(await lead()).getByRole('button'))
    const sheet = await screen.findByRole('dialog')
    expect(sheet).toHaveTextContent('Cards and a safety fund against Minimums only')
    expect(sheet).toHaveTextContent('Interest under Minimums only')
    expect(sheet).toHaveTextContent('$1,510')
    expect(sheet).toHaveTextContent('$1,200')
    expect(sheet).toHaveTextContent('Acme CardClear May 2027')
  })

  it('picks a plan by its tile, and the lead follows it', async () => {
    const { server, user } = show()
    const minimums = (await tiles()).getByRole('button', { name: /^Minimums only/ })
    expect(minimums).toHaveTextContent('4 years, $1,510 interest')
    expect(minimums).toHaveTextContent('Time to clear')
    await user.click(minimums)
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { cardPlan: 'minimums' } },
      ]),
    )
    await waitFor(async () =>
      expect(await lead()).toHaveTextContent(
        '4 years, $1,510 interest. All in on cards would save $1,260 of that interest.',
      ),
    )
    // Minimums only is what the others are measured against, so nothing reads as sooner.
    expect(timeline()).toHaveTextContent('Under Minimums only, in the order each card is paid off.')
    expect(timeline()).not.toHaveTextContent('sooner')
    // Its sheet shows what the plan its line names would save, not Minimums only against itself.
    await user.click(within(await lead()).getByRole('button'))
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'All in on cards against Minimums only',
    )
  })

  it('says why a plan could not be saved', async () => {
    planServer(
      { ...settingsHandlers(), get_money_plan: () => slowMinimums() },
      { '/api/actions/update_settings': failing('Settings are locked') },
    )
    renderPlanning(paths.cardPayoff())
    const user = userEvent.setup()
    await user.click((await tiles()).getByRole('button', { name: /^Minimums only/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Settings are locked')
  })

  it('warns in amber when this paycheck cannot pay the statements in full', async () => {
    show()
    const full = (await tiles()).getByRole('button', { name: /^All in on cards/ })
    expect(full).toHaveClass('short')
    expect(full).toHaveTextContent(
      'Your statements come to $2,000, and this paycheck can put $1,182 toward them.',
    )
  })

  it('draws each card against how long Minimums only would take', async () => {
    show()
    await lead()
    const rows = [...timeline().querySelectorAll('.payoff-row')]
    expect(rows.map((row) => row.textContent)).toEqual([
      'Acme Card$210 interestClear May 2027, 2 years 1 month sooner than Minimums only',
      'Beta Card$100 interestClear Aug 2027, 3 years 4 months sooner than Minimums only',
    ])
    const widths = rows.map((row) =>
      ['.payoff-fast', '.payoff-slow'].map((part) =>
        (row.querySelector(part) as HTMLElement).style.getPropertyValue('--w'),
      ),
    )
    expect(widths).toEqual([
      ['10.4%', '62.5%'],
      ['16.7%', '100%'],
    ])
  })

  it("shows how each card's months and interest are worked out", async () => {
    const { user } = show()
    await lead()
    await user.click(within(timeline()).getByRole('button'))
    const sheet = await screen.findByRole('dialog')
    expect(sheet).toHaveTextContent('Cards and a safety fund')
    expect(sheet).toHaveTextContent('Acme Card interest')
    expect(sheet).toHaveTextContent('Interest under Cards and a safety fund')
    expect(sheet).toHaveTextContent('gets at least its minimum payment')
    expect(sheet).toHaveTextContent('Acme CardClear May 2027')
  })

  it('says when a card is never cleared, by the plan or by Minimums only', async () => {
    const plan = slowMinimums()
    const [fastest, minimums] = [plan.options[2]!, plan.options[0]!]
    const [acme, beta] = fastest.outlook.debts as [Debt, Debt]
    fastest.outlook = {
      ...fastest.outlook,
      debts: [acme, { ...beta, months: null, paidOffDate: null }],
    }
    minimums.outlook = {
      ...minimums.outlook,
      debts: [{ ...acme, months: null, paidOffDate: null }, minimums.outlook.debts[1]!],
    }
    show(plan)
    await lead()
    expect(timeline()).toHaveTextContent('Clear May 2027, Minimums only never clears it')
    expect(timeline()).toHaveTextContent('Beta Card$100 interestNot clear in 50 years')
  })

  it('has no timeline and says so when no card carries a balance to pay down', async () => {
    const plan = moneyPlan()
    for (const option of plan.options) option.outlook = { ...option.outlook, months: 0, debts: [] }
    show(plan)
    const card = await lead()
    expect(card).toHaveTextContent('No card is carrying a balance worth paying down early.')
    expect(card).not.toHaveTextContent('Every card clear by')
    expect((await tiles()).getAllByText('No card debt')).toHaveLength(3)
    expect(screen.queryByRole('region', { name: 'When each card is clear' })).toBeNull()
  })

  it('saves which card extra goes to first, and says what it means', async () => {
    const { server, user } = show()
    expect(await screen.findByText(/costs the least interest/)).toBeInTheDocument()
    const order = within(screen.getByRole('group', { name: 'Extra goes first to' }))
    await user.click(order.getByRole('button', { name: 'Smallest balance' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { payoffOrder: 'balance' } },
      ]),
    )
    expect(await screen.findByText(/a card is cleared sooner/)).toBeInTheDocument()
  })

  it('charts the interest the cards charged each month this past year', async () => {
    show(undefined, interestPaid())
    const card = await screen.findByRole('region', { name: "Interest you've paid" })
    expect(card).toHaveTextContent(
      "Your cards charged $210 in interest over the past year, about $18 a month. At today's balances they cost about $85 a month.",
    )
    const chart = within(card).getByRole('img', { name: 'Card interest by month' })
    expect(chart).toHaveAccessibleDescription(/Oct \$90, Nov \$120\. Average \$18\./)
  })

  it('shows how the average a month is worked out, apart from what the cards cost now', async () => {
    show(undefined, interestPaid())
    const card = await screen.findByRole('region', { name: "Interest you've paid" })
    await userEvent.setup().click(within(card).getByRole('button'))
    const sheet = await screen.findByRole('dialog')
    expect(sheet).toHaveTextContent('The past 12 months')
    expect(sheet).toHaveTextContent('Charged $210 divided by Months 12')
    expect(sheet).toHaveTextContent(
      "At today's balances and APRs, the cards cost about $85 a month.",
    )
  })

  it('leaves out what the cards cost now when they carry no interest today', async () => {
    show(undefined, interestPaid(0))
    const card = await screen.findByRole('region', { name: "Interest you've paid" })
    expect(card).toHaveTextContent('about $18 a month.')
    expect(card).not.toHaveTextContent("At today's balances")
  })

  it('shows no interest chart when the cards charged none', async () => {
    show()
    await lead()
    expect(screen.queryByRole('region', { name: "Interest you've paid" })).toBeNull()
  })

  it('says why there is nothing to compare until Leeway knows the pay schedule', async () => {
    show(null)
    expect(await screen.findByText(/Once Leeway knows your pay schedule/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'How to pay your cards' })).toBeNull()
  })

  it('says why the plans could not be read', async () => {
    planServer({}, { '/api/actions/get_money_plan': failing('Database is down') })
    renderPlanning(paths.cardPayoff())
    expect(await screen.findByRole('alert')).toHaveTextContent('Database is down')
  })
})
