// The Spending tab's overview as a whole: its cards in the map's order, the lead that
// adds up on screen, the period arrows that only Spending has, and the latest
// transactions, and the trend cards leading a tap deeper.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { budgetFor, category, failing, heldToCash, holdRequest, transaction } from '../../test/fake'
import { planLimit } from '../../test/limit'
import { groceries, renderSpending, serveSpending } from '../../test/spending'
import { driversOf, EATING_OUT_UP } from '../../test/drivers'
import { exampleLately } from '../../test/spendingLately'
import { LATEST } from './LatestTransactions'

afterEach(() => vi.unstubAllGlobals())

/** November, day 17 of 30, with $240 of the $600 grocery budget spent. */
const november = budgetFor([groceries], [{ categoryId: groceries.id, amountCents: 24000 }])

/** Each finished period the arrows step back to, as get_budget describes it. */
const EARLIER: Record<number, { start: string; end: string; days: number }> = {
  [-1]: { start: '2026-10-01', end: '2026-10-31', days: 31 },
  [-2]: { start: '2026-09-01', end: '2026-09-30', days: 30 },
}

/** The budget `offset` periods back, finished when earlier than now. */
function budgetAt(offset: number) {
  if (offset === 0) return november
  const { start, end, days } = EARLIER[offset]!
  const period = { start, end, days, daysElapsed: days, daysLeft: 0, offset }
  return { ...november, period, totals: { ...november.totals, safePerDayCents: null } }
}

/** Every section card's name, top to bottom. */
const SECTIONS = [
  'Spent this month',
  'Against your usual',
  'Where your spending lands',
  'Spending categories',
  'Bills and subscriptions',
  'Latest transactions',
  'Spending over time',
  'Why it changed',
  'Top merchants',
]

const region = (name: string) => screen.getByRole('region', { name })
const lead = (name = 'Spent this month') => within(region(name))

describe('the Spending tab', () => {
  it('reads top to bottom as the map gives it', async () => {
    serveSpending(undefined, {
      get_spending_lately: () => exampleLately(),
      get_spending_drivers: () => driversOf(12_000, [EATING_OUT_UP]),
    })
    renderSpending()
    await screen.findByRole('region', { name: 'Against your usual' })
    await screen.findByRole('region', { name: 'Why it changed' })
    const names = screen
      .getAllByRole('region')
      .map((one) => one.getAttribute('aria-label'))
      .filter((name) => SECTIONS.includes(name!))
    expect(names).toEqual(SECTIONS)
  })

  it('keeps the title and arrows up while the budget loads, then shows the sections', async () => {
    serveSpending()
    const release = holdRequest('/api/actions/get_budget')
    renderSpending()
    expect(screen.getByRole('heading', { level: 1, name: 'Spending' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous period' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
    release()
    expect(await screen.findByRole('region', { name: 'Spent this month' })).toBeInTheDocument()
  })

  it('says why the budget could not load', async () => {
    serveSpending(
      [groceries],
      {},
      { '/api/actions/get_budget': failing('The database is down', 500) },
    )
    renderSpending()
    expect(await screen.findByRole('alert')).toHaveTextContent('The database is down')
  })
})

describe("Spending's lead", () => {
  it('leads with what was spent of the limit, what is left and where it went', async () => {
    serveSpending()
    renderSpending()
    await screen.findByRole('region', { name: 'Spent this month' })
    const card = region('Spent this month')
    expect(card).toHaveTextContent('Since Sun, Nov 1$240')
    expect(card).toHaveTextContent("Of your budgets' $600. $360 left through Mon, Nov 30.")
    expect(card).toHaveTextContent('Groceries $240That leaves $26 a day for the 14 days left')
  })

  it('leads with the paycheck and its plan while one is kept', async () => {
    serveSpending([groceries], { get_spending_limit: () => planLimit([20_000, 25_000]) })
    renderSpending()
    const card = await screen.findByRole('region', { name: 'Spent this paycheck' })
    expect(card).toHaveTextContent('Since Fri, Nov 13$250')
    expect(card).toHaveTextContent("Of your plan's $600. $350 left through Thu, Nov 26.")
  })

  it('names the one place to spend less when the pace ends past the plan', async () => {
    serveSpending([groceries], {
      get_spending_limit: () => ({ ...planLimit([20_000, 22_500]), projectedCents: 65_000 }),
      get_spending_lately: () => exampleLately(),
    })
    renderSpending()
    expect(await screen.findByText(/Eating out usually takes/)).toHaveTextContent(
      "At your recent pace you'd end $50 past it. Eating out usually takes about $57 over the 10 days left, so holding off on $50 of it keeps you inside.",
    )
  })

  it('counts what went where no budget is set, naming what most of it went to', async () => {
    const coffee = category('Coffee')
    serveSpending([groceries, coffee], {
      get_budget: () =>
        budgetFor(
          [groceries, coffee],
          [
            { categoryId: groceries.id, amountCents: 24000 },
            { categoryId: coffee.id, amountCents: 4500 },
          ],
        ),
    })
    renderSpending()
    await screen.findByRole('region', { name: 'Spent this month' })
    // $240 on groceries and $45 on coffee, off $600, is $315 left.
    const card = region('Spent this month')
    expect(card).toHaveTextContent('$285')
    expect(card).toHaveTextContent('$315 left')
    expect(card).toHaveTextContent('Groceries $240Coffee $45')
    expect(card).toHaveTextContent(/That leaves \$\d+ a day for the 14 days left/)
  })

  it('says how far past the limit in words, never a bare minus, with its tick inside the bar', async () => {
    serveSpending([groceries], { get_spending_limit: () => planLimit([50_000, 75_000]) })
    renderSpending()
    const card = await screen.findByRole('region', { name: 'Spent this paycheck' })
    expect(lead('Spent this paycheck').getByText('$150 past it')).toHaveClass('over')
    expect(card).not.toHaveTextContent('−')
    expect(card).toHaveTextContent('Groceries alone is past the whole plan.')
    // $750 spent is the whole bar, so the $600 plan stands at 80% of it.
    const tick = card.querySelector<HTMLElement>('.limit-track .tick')!
    expect(tick.style.left).toBe('80%')
  })

  it('opens the math: the limit, less what was spent, and each category', async () => {
    serveSpending([groceries], { get_spending_limit: () => planLimit([20_000]) })
    renderSpending()
    await screen.findByRole('region', { name: 'Spent this paycheck' })
    await userEvent
      .setup()
      .click(lead('Spent this paycheck').getByRole('button', { name: /Spent this paycheck/ }))
    const sheet = await screen.findByRole('dialog', { name: 'What you can still spend' })
    expect(sheet).toHaveTextContent('Your plan leaves to spend')
    expect(sheet).toHaveTextContent('Left$400')
    expect(within(sheet).getByText('Groceries')).toBeInTheDocument()
  })

  it('says why when the limit cannot be read', async () => {
    serveSpending([groceries], {}, { '/api/actions/get_spending_limit': failing('No answer.') })
    renderSpending()
    expect(await screen.findByText(/No answer/)).toBeInTheDocument()
    expect(screen.queryByText(/no budgets to measure/)).not.toBeInTheDocument()
  })

  it('shows no second figure to spend: Home alone holds it to the cash and goals', async () => {
    const held = heldToCash(
      budgetFor([groceries], [{ categoryId: groceries.id, amountCents: 24000 }], {
        setAsides: [
          { goalId: 'goal-bike', name: 'Road bike', color: '#E0622D', amountCents: 9000 },
        ],
      }),
      17_800,
    )
    serveSpending([groceries], { get_budget: () => held })
    renderSpending()
    await screen.findByRole('region', { name: 'Spent this month' })
    const page = document.querySelector('.page')!
    expect(page).not.toHaveTextContent(/safe to spend|safely spend|set aside/i)
  })

  it('says what went out with nothing budgeted, and offers suggested budgets next', async () => {
    const coffee = category('Coffee')
    serveSpending([coffee], {
      get_budget: () => budgetFor([coffee], [{ categoryId: coffee.id, amountCents: 4500 }]),
      suggest_budgets: () => ({ from: '2026-08-01', to: '2026-10-31', suggestions: [] }),
    })
    renderSpending()
    await screen.findByRole('region', { name: 'Spent this month' })
    expect(lead().getByText(/with no budgets to measure it against yet/)).toHaveTextContent(
      "You've spent $45 this month, with no budgets to measure it against yet.",
    )
    expect(document.querySelector('.limit-bar')).not.toBeInTheDocument()
    await userEvent.setup().click(lead().getByRole('button', { name: 'Suggest budgets' }))
    // They open right under the button, ahead of the pace chart, so they are in view on a phone.
    const suggestions = await screen.findByRole('region', { name: 'Suggested budgets' })
    expect(region('Spent this month').nextElementSibling).toBe(suggestions)
  })

  it('draws a limit that rollover carried to zero or below as all past it', async () => {
    const rolling = { ...groceries, rollover: true, rolloverSince: '2026-09-01' }
    serveSpending([rolling], {
      get_budget: () =>
        budgetFor([rolling], [{ categoryId: groceries.id, amountCents: 24000 }], {
          carries: new Map([[groceries.id, -70000]]),
        }),
    })
    renderSpending()
    await screen.findByRole('region', { name: 'Spent this month' })
    // $600 less $700 overspent before is -$100 budgeted: a budget all the same.
    expect(lead().queryByText(/no budgets/)).not.toBeInTheDocument()
    expect(lead().getByText('$340 past it')).toHaveClass('over')
    const tick = region('Spent this month').querySelector<HTMLElement>('.limit-track .tick')!
    expect(tick.style.left).toBe('0%')
  })
})

describe('the period arrows', () => {
  it('step back through earlier periods and forward to now, every section following', async () => {
    const server = serveSpending([groceries], {
      get_budget: (input) => budgetAt(Number(input.offset)),
    })
    renderSpending()
    const user = userEvent.setup()
    expect(await screen.findByText('November 2026 · Day 17 of 30')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next period' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Previous period' }))
    expect(await screen.findByText('October 2026 · Last month')).toBeInTheDocument()
    const october = within(await screen.findByRole('region', { name: 'Spent in October 2026' }))
    expect(october.getByText('40% of your budgets used.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Previous period' }))
    expect(await screen.findByText('September 2026 · 2 months ago')).toBeInTheDocument()
    expect(server.actions('get_spending_pace')).toContainEqual({ offset: -2 })
    await waitFor(() =>
      expect(server.actions('list_transactions')).toContainEqual({
        limit: LATEST,
        start: '2026-09-01',
        end: '2026-09-30',
      }),
    )
    expect(
      within(region('Top merchants')).getByRole('link', { name: /Top merchants/ }),
    ).toHaveAttribute('href', '/spending/activity?period=-2')

    await user.click(screen.getByRole('button', { name: 'Next period' }))
    await user.click(screen.getByRole('button', { name: 'Next period' }))
    expect(await screen.findByText('November 2026 · Day 17 of 30')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next period' })).toBeDisabled()
  })

  it('opens on the period the address names, as a page a tap deeper links back', async () => {
    const server = serveSpending([groceries], {
      get_budget: (input) => budgetAt(Number(input.offset)),
    })
    renderSpending('/spending?period=-1')
    expect(await screen.findByText('October 2026 · Last month')).toBeInTheDocument()
    expect(server.actions('get_budget')).toEqual([{ offset: -1 }])
    expect(screen.getByRole('button', { name: 'Next period' })).toBeEnabled()
  })
})

describe('the latest transactions and the trend cards', () => {
  it('lists a few of the latest transactions and leads on to all activity', async () => {
    const coffeeRun = transaction({ id: 'tx-1', date: '2026-11-16', name: 'Corner cafe' })
    const server = serveSpending([groceries], {
      list_transactions: () => ({ transactions: [coffeeRun], total: 1 }),
    })
    renderSpending()
    const latest = within(await screen.findByRole('region', { name: 'Latest transactions' }))
    expect(await latest.findByText('Corner cafe')).toBeInTheDocument()
    expect(server.actions('list_transactions')).toEqual([
      { limit: LATEST, start: '2026-11-01', end: '2026-11-30' },
    ])
    await userEvent.setup().click(latest.getByRole('link', { name: 'All activity' }))
    expect(await screen.findByText('Landed on /spending/activity')).toBeInTheDocument()
  })

  it('keeps an earlier period on screen when it leads on to all activity', async () => {
    serveSpending()
    renderSpending('/spending?period=-1')
    const latest = within(await screen.findByRole('region', { name: 'Latest transactions' }))
    expect(latest.getByRole('link', { name: 'All activity' })).toHaveAttribute(
      'href',
      '/spending/activity?period=-1',
    )
  })

  it('says when the period has no transactions yet', async () => {
    serveSpending()
    renderSpending()
    const latest = within(await screen.findByRole('region', { name: 'Latest transactions' }))
    expect(await latest.findByText('No transactions in this period yet.')).toBeInTheDocument()
  })

  it.each([
    ['Spending over time', /^Each month/, '/spending/activity'],
    ['Top merchants', /^Top merchants, this month/, '/spending/activity'],
  ])('opens %s on Spending over time', async (name, link, address) => {
    serveSpending()
    renderSpending()
    const card = within(await screen.findByRole('region', { name }))
    await userEvent.setup().click(card.getByRole('link', { name: link }))
    expect(await screen.findByText(`Landed on ${address}`)).toBeInTheDocument()
  })
})
