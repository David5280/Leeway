import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { SpendingLately } from '../../../../server/src/domain/spendingDays'
import type { Budget } from '../../api/client'
import {
  budgetFor,
  failing,
  fakeServer,
  heldToCash,
  renderSignedIn,
  transaction,
} from '../../test/fake'
import { COMPUTER, windowOf } from '../../test/frames'
import { exampleHorizon } from '../../test/horizon'
import { NO_BILLS } from '../../test/spending'
import { EATING_OUT, exampleLately, FOOD, paycheck } from '../../test/spendingLately'
import type { Horizon } from '../outcome'
import { SpendingPage } from './SpendingPage'

/** The budget with this much of the plan left, and plenty in checking unless said. */
const planLeft = (cents: number, inChecking = 500_000) =>
  heldToCash(budgetFor([], []), inChecking, [], cents)

interface Served {
  lately?: SpendingLately
  budget?: Budget
  horizon?: () => Horizon
  transactions?: ReturnType<typeof transaction>[]
}

async function openSpending({
  lately = exampleLately(),
  budget = planLeft(37_500),
  horizon = () => exampleHorizon(),
  transactions = [],
}: Served = {}) {
  const server = fakeServer({
    get_spending_lately: () => lately,
    get_budget: () => budget,
    get_horizon: horizon,
    get_unusual_spending: () => ({ holidays: null, oneOffs: [] }),
    get_spending_drivers: () => ({ change: null }),
    get_avoidable_fees: () => ({ since: '2025-11-17', totalCents: 0, fees: [] }),
    list_transactions: () => ({ transactions, total: transactions.length }),
    list_categories: () => [],
    list_bills: () => NO_BILLS,
    get_trends: () => [],
    top_merchants: () => [],
    suggest_budgets: () => ({ from: '2026-08-01', to: '2026-10-31', suggestions: [] }),
    list_alerts: () => [],
  })
  const page = renderSignedIn(<SpendingPage />, { route: '/horizon/spending' })
  const heading = await screen.findByRole('heading', { level: 1 })
  return { ...page, server, heading }
}

const why = () => document.querySelector('.hz-why')!.textContent
const readout = () => screen.getByRole('region', { name: 'Where things stand' })
const picture = () => screen.getByRole('region', { name: /day by day/i })
const where = () => screen.getByRole('region', { name: /^Where it went/ })
const lookAtDay = (value: number) =>
  fireEvent.change(screen.getByRole('slider', { name: 'The day to look at' }), {
    target: { value },
  })

/** The example with its running paycheck changed. */
function runningWith(changes: Partial<SpendingLately['stretches'][number]>): SpendingLately {
  const lately = exampleLately()
  const stretches = [...lately.stretches.slice(0, -1), { ...lately.stretches.at(-1)!, ...changes }]
  return { ...lately, stretches }
}

describe('the answer', () => {
  it('says what is left to spend, a day, where the pace ends and what runs high', async () => {
    const { heading } = await openSpending()
    expect(heading).toHaveTextContent('You can spend $375 before Fri, Nov 27')
    expect(why()).toBe(
      'That is $38 a day. At your recent pace you’d end $50 past your plan. ' +
        'Eating out is running $61 above usual.',
    )
  })

  it('says how much the pace leaves inside the plan', async () => {
    await openSpending({ lately: runningWith({ projectedCents: 48_000 }) })
    expect(why()).toContain('At your recent pace you’d end with $120 to spare.')
  })

  it('leaves the pace out while there is no telling', async () => {
    await openSpending({ lately: runningWith({ projectedCents: null }) })
    expect(why()).not.toContain('pace')
  })

  it('says how far past the plan it is, what ran high, and what waiting is worth', async () => {
    const { heading } = await openSpending({ lately: runningWith({ limitCents: 10_000 }) })
    expect(heading).toHaveTextContent('You’re $125 past this paycheck’s plan')
    await waitFor(() =>
      expect(why()).toBe(
        'Eating out ran $61 above usual. What can wait until Fri, Nov 27 is worth waiting for. ' +
          'Each $100 you hold off on saves about $26 a year in interest.',
      ),
    )
  })

  it('says what waiting earns once there is no debt to pay, or nothing', async () => {
    const usesOf = (kind: 'savings' | 'debt', percent: number) => () => {
      const horizon = exampleHorizon()
      const use = { kind, accountId: null, name: null, percent, range: null }
      return { ...horizon, nextDollar: { uses: [use], close: false } } as Horizon
    }
    const past = { lately: runningWith({ limitCents: 10_000 }) }
    const { unmount } = await openSpending({ ...past, horizon: usesOf('savings', 4) })
    await waitFor(() => expect(why()).toContain('hold off on earns about $4 a year.'))
    unmount()
    await openSpending({ ...past, horizon: usesOf('debt', 0) })
    expect(why()).toMatch(/worth waiting for\.$/)
  })

  it('speaks of the budgets while they are what it is held to', async () => {
    const byBudget = { ...runningWith({ limitCents: 10_000 }), by: 'budget' as const }
    const { heading, unmount } = await openSpending({ lately: byBudget })
    expect(heading).toHaveTextContent('You’re $125 past this month’s budgets')
    expect(readout()).toHaveTextContent('Over budget$125')
    expect(picture()).toHaveAccessibleName('Each month, day by day')
    unmount()
    await openSpending({ lately: { ...exampleLately(), by: 'budget' } })
    expect(why()).toContain('$50 past your budgets.')
  })

  it('is firm when checking is spoken for', async () => {
    const { heading } = await openSpending({ budget: planLeft(37_500, 0) })
    expect(heading).toHaveTextContent('Hold off on spending until Fri, Nov 27')
  })

  it('gives a reason of its own when there is none to pass on', async () => {
    const budget = planLeft(37_500, 0)
    const spendable = { ...budget.spendable!, note: null }
    await openSpending({ budget: { ...budget, spendable } })
    expect(why()).toBe('What is in checking is spoken for until then.')
  })

  it('offers a plan when there is nothing to hold spending to', async () => {
    const { heading } = await openSpending({ budget: budgetFor([], []) })
    expect(heading).toHaveTextContent('You’ve spent $225 this month')
    expect(screen.getByRole('link', { name: 'Plan your paycheck' })).toHaveAttribute(
      'href',
      '/plan',
    )
  })

  it('says why when spending cannot be read', async () => {
    fakeServer(
      { get_budget: () => planLeft(0), list_alerts: () => [] },
      { '/api/actions/get_spending_lately': failing('No answer.') },
    )
    renderSignedIn(<SpendingPage />, { route: '/horizon/spending' })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leeway couldn’t read your spending just now. No answer.',
    )
    expect(screen.getByRole('link', { name: 'Open the current page' })).toHaveAttribute(
      'href',
      '/spending',
    )
  })
})

describe('moving along the picture', () => {
  it('starts on today, and says so when nothing has come in yet', async () => {
    await openSpending()
    expect(readout()).toHaveTextContent('Today, Tue, Aug 25')
    expect(readout()).toHaveTextContent('Today$0Since Aug 21$225Left to spend$375')
    expect(readout()).toHaveTextContent('Nothing has come in from today yet.')
  })

  it('tells about the day it stops on, and the paycheck that day is in', async () => {
    await openSpending()
    // Two weeks and nine days in: the day the clothes were bought.
    lookAtDay(23)
    expect(readout()).toHaveTextContent('Sun, Aug 2')
    expect(readout()).toHaveTextContent('That day$180Since Jul 24$560Left to spend$40')
    expect(readout()).toHaveTextContent('All of it went to Clothes.')
    expect(where()).toHaveAccessibleName('Where it went, Jul 24 to Aug 6')
    lookAtDay(27)
    expect(readout()).toHaveTextContent('Past your plan$80')
    expect(readout()).toHaveTextContent('Nothing was spent that day.')
  })

  it('names the biggest part of a mixed day, and no plan where there was none', async () => {
    await openSpending()
    lookAtDay(28)
    expect(readout()).toHaveTextContent('The most went to Groceries, $60.')
    expect(readout()).not.toHaveTextContent('plan')
  })

  it('says what came back for things bought before', async () => {
    const { days } = paycheck('2026-08-21', [[1, EATING_OUT, -2_500]], {}, 5)
    await openSpending({ lately: runningWith({ days }) })
    expect(where()).toHaveTextContent('You also got $25 back for things bought before.')
  })

  it('goes by where the pointer is', async () => {
    await openSpending()
    fireEvent.pointerDown(screen.getByRole('group', { name: 'The day to look at' }), { clientX: 0 })
    expect(readout()).toHaveTextContent('Fri, Jul 10')
  })
})

describe('the picture', () => {
  it('says what its colors are, and marks the plan and where the running paycheck heads', async () => {
    await openSpending()
    const legend = within(within(picture()).getByRole('list'))
    expect(legend.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Essentials',
      'Fun',
      'Not sorted yet',
      'Past your plan',
    ])
    // One went past its plan, three had one.
    expect(document.querySelectorAll('.hz-climbs .hz-owe.hz-fill')).toHaveLength(1)
    expect(document.querySelectorAll('.hz-held')).toHaveLength(3)
    expect(document.querySelectorAll('.hz-heading')).toHaveLength(1)
    expect(picture()).toHaveTextContent('$680')
  })

  it('names the plan and the heading on one line apart, or the plan alone', async () => {
    windowOf(COMPUTER)
    const { unmount } = await openSpending({ lately: runningWith({ projectedCents: 90_000 }) })
    expect(picture()).toHaveTextContent('about $900')
    unmount()
    await openSpending({ lately: runningWith({ projectedCents: 60_500 }) })
    expect(picture()).toHaveTextContent('$600')
    expect(picture()).not.toHaveTextContent('about $605')
  })

  it('shades the holidays', async () => {
    const stretches = [paycheck('2026-12-11', []), paycheck('2026-12-25', [], {}, 2)]
    await openSpending({ lately: exampleLately({ today: '2026-12-26', stretches }) })
    expect(document.querySelectorAll('.hz-season')).toHaveLength(1)
    expect(picture()).toHaveTextContent('Holidays')
  })

  it('draws one paycheck alone while there is no other', async () => {
    const [running] = exampleLately().stretches.slice(-1)
    await openSpending({
      lately: exampleLately({
        stretches: [{ ...running!, limitCents: null, projectedCents: null }],
      }),
    })
    expect(within(picture()).getByRole('heading')).toHaveTextContent('Day by day')
    expect(document.querySelectorAll('.hz-held')).toHaveLength(0)
  })
})

describe('whether the plan is one that is kept', () => {
  const finished = (cents: number[]) => [
    ...cents.map((one, index) => paycheck(`2026-0${index + 3}-06`, [[0, FOOD, one]])),
    exampleLately().stretches.at(-1)!,
  ]
  const opened = (cents: number[]) =>
    openSpending({ lately: exampleLately({ stretches: finished(cents) }) })

  it('says nothing of a habit before there is one', async () => {
    await opened([1_000, 1_000])
    expect(picture()).toHaveTextContent('The line across is what each was held to.')
  })

  it('says so when it always is', async () => {
    await opened([1_000, 1_000, 1_000])
    expect(picture()).toHaveTextContent(
      'Outside the holidays, your last 3 paychecks all stayed inside their plan.',
    )
  })

  it('says how far past it usually ends, and offers more room when that is most times', async () => {
    const { unmount } = await opened([1_000, 1_000, 70_000])
    expect(picture()).toHaveTextContent(
      '1 of your last 3 paychecks went past their plan, usually by about $100.',
    )
    expect(within(picture()).queryByRole('link')).toBeNull()
    unmount()
    await opened([1_000, 80_000, 70_000])
    expect(picture()).toHaveTextContent(
      '2 of your last 3 paychecks went past their plan, usually by about $150.',
    )
    expect(within(picture()).getByRole('link', { name: 'give it more room' })).toHaveAttribute(
      'href',
      '/plan',
    )
  })

  it('speaks of the budgets, or of nothing held to', async () => {
    const stretches = finished([1_000, 80_000, 70_000])
    const { unmount } = await openSpending({ lately: exampleLately({ by: 'budget', stretches }) })
    expect(picture()).toHaveTextContent('2 of your last 3 months went past today’s budgets')
    expect(within(picture()).getByRole('link', { name: 'give them more room' })).toHaveAttribute(
      'href',
      '/spending',
    )
    unmount()
    await openSpending({ lately: exampleLately({ by: null }) })
    expect(picture()).toHaveTextContent('Everyday spending, bills left out.')
  })
})

describe('where it went', () => {
  const rowNamed = (name: RegExp) => within(where()).getByRole('button', { name })

  it('sets each category beside its usual, on one scale', async () => {
    await openSpending()
    const [food, out, unsorted] = within(where()).getAllByRole('listitem')
    expect(food).toHaveTextContent('Groceries$120$30 below usual')
    expect(food!.querySelector('.hz-bar')).toHaveStyle({ width: '80%' })
    expect(food!.querySelector('.hz-usual')).toHaveStyle({ left: '100%' })
    expect(out).toHaveTextContent('Eating out$90$61 above usual')
    expect(unsorted).toHaveTextContent('Not sorted yet$15Not a usual one')
    // Nothing to open there but the way to sort it.
    expect(within(unsorted!).getByRole('link')).toHaveAttribute(
      'href',
      '/spending/activity?category=uncategorized',
    )
  })

  it('compares with nothing while usual is not known', async () => {
    const lately = exampleLately()
    const categories = lately.categories.map((one) => ({ ...one, usualCents: null }))
    await openSpending({ lately: { ...lately, categories } })
    expect(where()).not.toHaveTextContent('usual')
    await userEvent.click(rowNamed(/Eating out/))
    expect(where()).not.toHaveTextContent('Try spending less')
    expect(
      within(where()).getByRole('link', { name: 'Everything about Eating out' }),
    ).toHaveAttribute('href', `/spending/${EATING_OUT}`)
  })

  it('shows what spending less in one would do for everything else, and closes again', async () => {
    await openSpending()
    await userEvent.click(rowNamed(/Eating out/))
    const slider = await within(where()).findByRole('slider')
    expect(where()).toHaveTextContent('It usually takes $174 a month. Try spending less:')
    expect(where()).toHaveTextContent('Slide it to see what the money could do instead.')
    expect(slider).toHaveAttribute('max', '17000')
    fireEvent.change(slider, { target: { value: '10000' } })
    expect(slider).toHaveAttribute('aria-valuetext', '$100 less a month')
    expect(where()).toHaveTextContent(
      /\$100 less a month goes to your list instead\. That saves \$\d+ of interest/,
    )
    expect(where()).toHaveTextContent(
      /it could add \$[\d,]+ to \$[\d,]+ by age 65, in today’s dollars/,
    )
    await userEvent.click(rowNamed(/Eating out/))
    expect(within(where()).queryByRole('slider')).toBeNull()
  })

  it('promises nothing of retirement without a birth year', async () => {
    await openSpending({ horizon: () => ({ ...exampleHorizon(), later: null }) })
    await userEvent.click(rowNamed(/Eating out/))
    fireEvent.change(await within(where()).findByRole('slider'), { target: { value: '5000' } })
    expect(where()).not.toHaveTextContent('it could add')
  })

  it('lists six until asked for the rest', async () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    const bought = names.map((name, index) => [0, name, 1_000 * (index + 1)] as const)
    const categories = names.map((name) => ({
      categoryId: name,
      name,
      job: 'fun' as const,
      usualCents: 0,
    }))
    await openSpending({
      lately: exampleLately({ categories, stretches: [paycheck('2026-08-21', bought, {}, 5)] }),
    })
    expect(within(where()).getAllByRole('listitem')).toHaveLength(6)
    await userEvent.click(within(where()).getByRole('button', { name: 'Show 2 more' }))
    expect(within(where()).getAllByRole('listitem')).toHaveLength(8)
  })

  it('says so when nothing is spent yet', async () => {
    await openSpending({
      lately: exampleLately({ stretches: [paycheck('2026-08-21', [], {}, 5)] }),
    })
    expect(where()).toHaveTextContent('Nothing spent yet.')
  })
})

describe('what was bought', () => {
  const bought = (id: string, amountCents: number, more = {}) =>
    transaction({ id, name: `Shop ${id}`, date: '2026-08-24', amountCents, ...more })
  const purchases = () => screen.getByRole('region', { name: /purchases$|^Bought/ })

  it('starts on the latest, with only what was bought', async () => {
    const partner = { accountId: 'x', accountName: 'Savings' } as never
    const { server } = await openSpending({
      transactions: [
        bought('1', 1_250),
        bought('2', -900),
        bought('3', 5_000, { transfer: partner }),
      ],
    })
    await waitFor(() => expect(purchases()).toHaveTextContent('$12.50'))
    expect(within(purchases()).getAllByRole('listitem')).toHaveLength(1)
    expect(purchases()).toHaveTextContent('Aug 24')
    expect(server.actions('list_transactions')[0]).toMatchObject({ start: '2026-08-21' })
  })

  it('follows the day looked at, once it is settled on', async () => {
    const { server } = await openSpending()
    lookAtDay(22)
    lookAtDay(23)
    await waitFor(() => expect(purchases()).toHaveAccessibleName('Bought Sun, Aug 2'))
    await waitFor(() => expect(purchases()).toHaveTextContent('Nothing to show here.'))
    const days = server
      .actions('list_transactions')
      .map((input) => (input as { start: string }).start)
    expect(days).toEqual(['2026-08-21', '2026-08-02'])
  })
})

describe('the tabs in the new look', () => {
  it('stay in it', async () => {
    await openSpending()
    const tab = (name: string) => screen.getAllByRole('link', { name })[0]
    expect(tab('Home')).toHaveAttribute('href', '/horizon')
    expect(tab('Spending')).toHaveAttribute('aria-current', 'page')
    expect(tab('Wealth')).toHaveAttribute('href', '/horizon/wealth')
  })
})

describe('the budgets under the picture', () => {
  const cards = () => within(screen.getByRole('region', { name: 'Budgets, bills and trends' }))

  it('holds every budget, the bills, the longer trend and who it went to', async () => {
    await openSpending()
    for (const name of [
      'Spending categories',
      'Bills and subscriptions',
      'Spending over time',
      'Top merchants',
    ]) {
      expect(await cards().findByRole('region', { name })).toBeVisible()
    }
  })

  it('starts a new category, and suggests budgets from past spending', async () => {
    await openSpending()
    await userEvent.click(await cards().findByRole('button', { name: 'New category' }))
    expect(cards().getByRole('button', { name: 'Cancel' })).toBeVisible()
    await userEvent.click(cards().getByRole('button', { name: 'Suggest from my spending' }))
    expect(await cards().findByRole('region', { name: /suggested/i })).toBeVisible()
  })

  it('steps back to an earlier period, where budgets only read', async () => {
    const { server } = await openSpending()
    await userEvent.click(cards().getByRole('button', { name: 'Previous period' }))
    await waitFor(() => expect(server.actions('get_budget')).toContainEqual({ offset: -1 }))
    expect(cards().queryByRole('region', { name: 'Bills and subscriptions' })).toBeNull()
  })
})
