// Paying off your debts (pages/CardPayoff.tsx): what the cards cost a month
// and how that adds up, the plans drawn one at a time (where this paycheck
// goes and how the balance falls) with the one to keep, when each card is
// paid off under it, the interest paid this past year, and the payoff order.
// The fixture's Split with savings pays off both cards in 8 months.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { moneyPlan } from '../../../test/moneyPlan'
import { account, debtPlans, planServer, renderPlanning } from '../../../test/planning'
import { failing, settingsHandlers } from '../../../test/fake'
import { paths } from '../../../routes'
import type { MoneyPlan, PlanOption } from './planText'

type Debt = PlanOption['outlook']['debts'][number]

/** The fixture, with Minimum payments taking 30 months for Acme Card and 48 for Beta Card. */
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

/** Two cards carrying balances: Acme at 28% and Beta with no APR yet. */
const COST_CARDS = [
  {
    id: 'card-acme',
    name: 'Acme Card',
    balanceCents: 300_000,
    aprPercent: 28,
    monthlyInterestCents: 7_000,
  },
  {
    id: 'card-beta',
    name: 'Beta Card',
    balanceCents: 100_000,
    aprPercent: null,
    monthlyInterestCents: null,
  },
]

/** A year of card interest: nothing for ten months, then $90 and $120 (the running month). */
function interestPaid(monthlyInterestCents = 8_500) {
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: `${i < 1 ? 2025 : 2026}-${String(((i + 11) % 12) + 1).padStart(2, '0')}-01`,
    cents: 0,
  }))
  months[10]!.cents = 9_000
  months[11]!.cents = 12_000
  return {
    cards: COST_CARDS,
    monthlyInterestCents,
    missingApr: 1,
    paid: { months, totalCents: 21_000 },
  }
}

function show(plan: MoneyPlan | null = slowMinimums(), interest?: ReturnType<typeof interestPaid>) {
  const server = planServer({
    ...settingsHandlers(),
    get_money_plan: () => plan,
    ...(interest && { get_card_interest: () => interest }),
    update_account: () => ({}),
  })
  renderPlanning(paths.cardPayoff())
  return { server, user: userEvent.setup() }
}

const plans = async () =>
  within(await screen.findByRole('group', { name: 'How to pay your cards' }))
const timeline = () => screen.findByRole('region', { name: 'When each card is paid off' })
const cost = () => screen.findByRole('region', { name: 'What your cards cost' })

describe('Paying off your debts', () => {
  it('leads with what the cards cost a month, each card drawn against what they all owe', async () => {
    show(undefined, interestPaid(7_000))
    const card = await cost()
    expect(card).toHaveTextContent('Your cards cost you$70 a month in interest')
    const rows = [...card.querySelectorAll('.cost-row')]
    expect(rows.map((row) => row.textContent)).toEqual([
      'Acme Card$3,00028% rate · $70 a month in interest',
      'Beta Card$1,000Add its APR to see its interest',
    ])
    const widths = rows.map((row) =>
      (row.querySelector('.payoff-fast') as HTMLElement).style.getPropertyValue('--w'),
    )
    expect(widths).toEqual(['75%', '25%'])
    // A section of Plan, lit among its others.
    expect(screen.getByRole('link', { name: 'Debts', current: 'page' })).toHaveAttribute(
      'href',
      '/plan/cards',
    )
  })

  it('shades what each card carried over, says why it charges interest and when that stops', async () => {
    const acme = { id: 'card-acme', name: 'Acme Card', type: 'credit' as const }
    const beta = { id: 'card-beta', name: 'Beta Card', type: 'credit' as const }
    const plans = debtPlans([
      { ...acme, balanceCents: 300_000, aprBps: 2_800, minimumCents: null },
      { ...beta, balanceCents: 100_000, aprBps: 2_000, minimumCents: null },
    ])
    const carried = plans.debts.map((debt) => ({
      ...debt,
      carriedCents: debt.id === acme.id ? 120_000 : 0,
    }))
    planServer({
      ...settingsHandlers(),
      get_money_plan: () => slowMinimums(),
      get_card_interest: () => interestPaid(7_000),
      plan_debt_payoff: () => ({
        ...plans,
        debts: carried,
        yourPlan: {
          cardPlan: 'statement',
          debtFreeDate: '2027-03-01',
          months: 4,
          totalInterestCents: 9_000,
          monthlyPaymentCents: 80_000,
        },
      }),
    })
    renderPlanning(paths.cardPayoff())
    const card = await cost()
    expect(
      await within(card).findByText(
        'It stops about Mar 2027 on your plan, if new charges are paid off each month.',
      ),
    ).toBeInTheDocument()
    const rows = [...card.querySelectorAll('.cost-row')]
    expect(rows[0]).toHaveTextContent(
      '$1,200.00 carried over from the last statement, so new charges pay interest too.',
    )
    expect(rows[1]).toHaveTextContent(
      'Nothing carried over, so paying each statement in full charges no interest.',
    )
    // $1,200 of Acme's $3,000 is 40% of its bar.
    expect((rows[0]!.querySelector('.payoff-carried') as HTMLElement).style.width).toBe('40%')
  })

  it('shows only the rate of a card that charges no interest, never $0 a month', async () => {
    const total = interestPaid(7_000)
    const beta = { ...COST_CARDS[1]!, aprPercent: 22, monthlyInterestCents: 0 }
    show(slowMinimums(), { ...total, cards: [COST_CARDS[0]!, beta], missingApr: 0 })
    const rows = [...(await cost()).querySelectorAll('.cost-row')]
    expect(rows[0]).toHaveTextContent('28% rate · $70 a month in interest')
    expect(rows[1]).toHaveTextContent('22% rate')
    expect(rows[1]).not.toHaveTextContent('a month in interest')
  })

  it('shows what the cards cost before the card plans are worked out', async () => {
    show(null, interestPaid(7_000))
    expect(await cost()).toHaveTextContent('Your cards cost you$70 a month in interest')
    expect(screen.getByRole('region', { name: 'Card plans' })).toHaveTextContent(
      'Once Leeway knows your pay schedule',
    )
  })

  it("adds up each card's interest a month when tapped", async () => {
    const { user } = show(undefined, interestPaid(7_000))
    await user.click(within(await cost()).getByRole('button', { name: /Your cards cost you/ }))
    const sheet = await screen.findByRole('dialog')
    expect(sheet).toHaveTextContent('What your cards cost a month')
    expect(sheet).toHaveTextContent('$3,000 owed at 28%')
    expect(sheet).toHaveTextContent('One card has no APR yet, so it is left out.')
  })

  it('renames a card in place from the pencil by its name', async () => {
    const { server, user } = show(undefined, interestPaid(7_000))
    await user.click(within(await cost()).getByRole('button', { name: 'Rename Acme Card' }))
    const field = screen.getByRole('textbox', { name: 'Card name' })
    expect(field).toHaveFocus()
    await user.clear(field)
    await user.type(field, '  Sapphire Reserve {Enter}')
    await waitFor(() =>
      expect(server.actions('update_account')).toEqual([
        { id: 'card-acme', displayName: 'Sapphire Reserve' },
      ]),
    )
    // Saved, the field closes and the pencil is back by the card's name.
    expect(
      await within(await cost()).findByRole('button', { name: 'Rename Acme Card' }),
    ).toBeVisible()
  })

  it("gives a card the bank's name back when its field is emptied", async () => {
    const { server, user } = show(undefined, interestPaid(7_000))
    await user.click(within(await cost()).getByRole('button', { name: 'Rename Beta Card' }))
    await user.clear(screen.getByRole('textbox', { name: 'Card name' }))
    await user.tab()
    await waitFor(() =>
      expect(server.actions('update_account')).toEqual([{ id: 'card-beta', displayName: null }]),
    )
  })

  it('keeps the name as it was on Escape, or when it was left unchanged', async () => {
    const { server, user } = show(undefined, interestPaid(7_000))
    const card = await cost()
    await user.click(within(card).getByRole('button', { name: 'Rename Acme Card' }))
    await user.type(screen.getByRole('textbox', { name: 'Card name' }), ' Gold{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Card name' })).toBeNull()
    await user.click(within(card).getByRole('button', { name: 'Rename Acme Card' }))
    await user.tab()
    expect(screen.queryByRole('textbox', { name: 'Card name' })).toBeNull()
    expect(server.actions('update_account')).toEqual([])
  })

  it('saves a rename once, though the field is left while it saves', async () => {
    const server = planServer({
      ...settingsHandlers(),
      get_money_plan: () => slowMinimums(),
      get_card_interest: () => interestPaid(7_000),
      // Never answers, so the rename is still saving when the field is left.
      update_account: () => new Promise(() => {}),
    })
    renderPlanning(paths.cardPayoff())
    const user = userEvent.setup()
    await user.click(within(await cost()).getByRole('button', { name: 'Rename Acme Card' }))
    await user.type(screen.getByRole('textbox', { name: 'Card name' }), ' Gold{Enter}')
    await user.tab()
    expect(server.actions('update_account')).toEqual([
      { id: 'card-acme', displayName: 'Acme Card Gold' },
    ])
  })

  it('keeps the field open with the reason when a rename fails', async () => {
    const server = planServer({
      ...settingsHandlers(),
      get_money_plan: () => slowMinimums(),
      get_card_interest: () => interestPaid(7_000),
      update_account: failing('That name is too long'),
    })
    renderPlanning(paths.cardPayoff())
    const user = userEvent.setup()
    await user.click(within(await cost()).getByRole('button', { name: 'Rename Acme Card' }))
    await user.type(screen.getByRole('textbox', { name: 'Card name' }), ' Gold{Enter}')
    expect(await screen.findByText('That name is too long')).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Card name' })).toHaveValue('Acme Card Gold')
    expect(server.actions('update_account')).toHaveLength(1)
  })

  it('leaves the cost out when no card carries a balance', async () => {
    show()
    await plans()
    expect(screen.queryByRole('region', { name: 'What your cards cost' })).toBeNull()
  })

  it('lists every debt, loans included, after the card plans, under one heading', async () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Paying off your debts' })).toBeVisible()
    // No accounts yet: the debts still say so, and still offer to add a loan.
    const debts = await screen.findByRole('region', { name: 'Debts' })
    expect(within(debts).getByRole('button', { name: 'Add a loan' })).toBeVisible()
    const plans = screen.getByRole('region', { name: 'How to pay them' })
    expect(plans.compareDocumentPosition(debts)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    // The old way there, a link to another page, is gone.
    expect(screen.queryByRole('region', { name: 'Every debt' })).toBeNull()
  })

  it('shows your plan first: what it does, when it ends the debt and what it costs', async () => {
    show()
    const group = await plans()
    expect(group.getByRole('button', { name: 'Split with savings' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const card = screen.getByRole('region', { name: 'How to pay them' })
    expect(card).toHaveTextContent(
      'Until your $1,000 safety fund is full, 50% of spare money goes to it.Your plan',
    )
    expect(card.querySelector('.plan-figures')).toHaveTextContent(
      'WhenCards paid off Aug 2027Interest in all$310',
    )
    expect(card).toHaveTextContent('Dates assume your pay, bills and budgets stay the same')
  })

  it('splits this paycheck in a bar: to cards to the cent, then the safety fund, bills and spending', async () => {
    show()
    await plans()
    const card = screen.getByRole('region', { name: 'How to pay them' })
    expect(card.querySelector('.plan-bar-key')).toHaveTextContent(
      'To cards $591.00To your safety fund $591Bills $600Yours to spend $1,218',
    )
    const grows = [...card.querySelectorAll<HTMLElement>('.plan-bar-part')].map(
      (part) => part.style.flexGrow,
    )
    expect(grows).toEqual(['59100', '59100', '60000', '121800'])
    // The cash already in checking is planned too, so the parts add up to the two together.
    expect(card).toHaveTextContent('This paycheck, $2,500, and $500 already in checking')
  })

  it('draws the balance falling to nothing over the same two years as every plan', async () => {
    show()
    await plans()
    const chart = screen.getByRole('img', { name: 'Paid off. Cards paid off Aug 2027.' })
    const line = chart.querySelector('.plan-chart-line')!.getAttribute('d')!
    expect(line.startsWith('M0 0 L13.3 15 ')).toBe(true)
    // Paid off at 8 of the 24 months: a third of the way across, at the bottom.
    expect(line.endsWith('L106.7 120')).toBe(true)
    expect(chart).toHaveTextContent('Paid off')
    expect(screen.getByText('What your cards owe, from', { exact: false })).toHaveTextContent(
      'What your cards owe, from $2,000.00 now',
    )
    expect(chart.closest('figure')).toHaveTextContent('NowIn 2 years')
  })

  it('looks at another plan without saving it, then keeps it from Make this my plan', async () => {
    const { server, user } = show()
    await user.click((await plans()).getByRole('button', { name: 'Minimum payments' }))
    const chart = screen.getByRole('img', { name: 'Still $1,000 owed. Cards paid off Dec 2030.' })
    expect(chart).toHaveTextContent('Still $1,000 owed')
    expect(screen.getByRole('region', { name: 'How to pay them' })).toHaveTextContent(
      'Cards paid off Dec 2030Interest in all$1,510',
    )
    expect(server.actions('update_settings')).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Make this my plan' }))
    await waitFor(() =>
      expect(server.actions('update_settings')).toEqual([
        { savingsPlan: { cardPlan: 'minimums' } },
      ]),
    )
    await waitFor(async () =>
      expect(await timeline()).toHaveTextContent('This paycheck sends $50 to cards and $1,132'),
    )
    expect(screen.getByText('Your plan', { selector: '.badge' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Make this my plan' })).toBeNull()
  })

  it('says why a plan could not be saved', async () => {
    planServer(
      { ...settingsHandlers(), get_money_plan: () => slowMinimums() },
      { '/api/actions/update_settings': failing('Settings are locked') },
    )
    renderPlanning(paths.cardPayoff())
    const user = userEvent.setup()
    await user.click((await plans()).getByRole('button', { name: 'Minimum payments' }))
    await user.click(screen.getByRole('button', { name: 'Make this my plan' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Settings are locked')
  })

  it('warns in amber when this paycheck cannot pay the statements in full', async () => {
    const { user } = show()
    await user.click((await plans()).getByRole('button', { name: 'Pay statements in full' }))
    expect(screen.getByText(/of your statements unpaid/)).toHaveTextContent(
      'This paycheck leaves $818.00 of your statements unpaid.',
    )
  })

  it('lists when each card is paid off, its bar against the slowest card, and what this paycheck sends', async () => {
    show()
    const card = await timeline()
    const rows = [...card.querySelectorAll('.payoff-row')]
    expect(rows.map((row) => row.textContent)).toEqual([
      'Acme CardMay 2027$210 interest until then',
      'Beta CardAug 2027$100 interest until then',
    ])
    const widths = rows.map((row) =>
      (row.querySelector('.payoff-fast') as HTMLElement).style.getPropertyValue('--w'),
    )
    expect(widths).toEqual(['62.5%', '100%'])
    expect(card).toHaveTextContent(
      'This paycheck sends $591 to cards and $591 to your safety fund.',
    )
  })

  it("shows how each card's months and interest are worked out", async () => {
    const { user } = show()
    await user.click(within(await timeline()).getByRole('button'))
    const sheet = await screen.findByRole('dialog')
    expect(sheet).toHaveTextContent('Split with savings')
    expect(sheet).toHaveTextContent('Acme Card interest')
    expect(sheet).toHaveTextContent('Interest under Split with savings')
    expect(sheet).toHaveTextContent('gets at least its minimum payment')
    expect(sheet).toHaveTextContent('Acme CardPaid off May 2027')
  })

  it('says when a card is never paid off under the plan', async () => {
    const plan = slowMinimums()
    const withSavings = plan.options[2]!
    const [acme, beta] = withSavings.outlook.debts as [Debt, Debt]
    withSavings.outlook = {
      ...withSavings.outlook,
      debts: [acme, { ...beta, months: null, paidOffDate: null }],
    }
    show(plan)
    expect(await timeline()).toHaveTextContent('Beta CardNot in 50 years$100 interest until then')
  })

  it('has no timeline when no card carries a balance to pay down', async () => {
    const plan = moneyPlan()
    for (const option of plan.options) option.outlook = { ...option.outlook, months: 0, debts: [] }
    show(plan)
    await plans()
    expect(screen.getByText('No card debt')).toBeInTheDocument()
    // Nothing to pay down draws no line.
    expect(screen.queryByRole('img', { name: /Cards paid off|No card debt/ })).toBeNull()
    expect(screen.queryByRole('region', { name: 'When each card is paid off' })).toBeNull()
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

  it("asks for the debts' plans again when the order changes, so the mark follows it", async () => {
    const owed = account({
      id: 'acct-acme',
      name: 'Acme Card',
      type: 'credit',
      balanceCents: 90_000,
    })
    const server = planServer({
      ...settingsHandlers(),
      get_money_plan: () => slowMinimums(),
      list_accounts: () => [owed],
      plan_debt_payoff: () => null,
    })
    renderPlanning(paths.cardPayoff())
    const user = userEvent.setup()
    await waitFor(() => expect(server.actions('plan_debt_payoff')).toHaveLength(1))
    const order = within(await screen.findByRole('group', { name: 'Extra goes first to' }))
    await user.click(order.getByRole('button', { name: 'Smallest balance' }))
    await waitFor(() => expect(server.actions('plan_debt_payoff')).toHaveLength(2))
  })

  it('charts the interest the cards charged each month this past year, with no paragraph', async () => {
    show(undefined, interestPaid())
    const card = await screen.findByRole('region', { name: "Interest you've paid" })
    expect(card).toHaveTextContent('Interest paid, past year$210')
    expect(card).not.toHaveTextContent('Your cards charged')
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

  it('shows no interest chart when the cards charged none', async () => {
    show()
    await plans()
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
