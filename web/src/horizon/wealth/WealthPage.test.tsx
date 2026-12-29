import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { NetWorth } from '../../api/client'
import type { RetirementInput } from '../../../../server/src/domain/retirement/plan'
import { account, failing, fakeServer, renderSignedIn, type Handlers } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { planServer, retirementOf } from '../../test/planning'
import { pension } from '../../test/profile'
import { WealthPage } from './WealthPage'

const point = (date: string, assetsCents: number, liabilitiesCents: number) => ({
  date,
  assetsCents,
  liabilitiesCents,
  netWorthCents: assetsCents - liabilitiesCents,
})

const HISTORY = [
  point('2025-01-10', 9_000_000, 700_000),
  point('2025-08-01', 9_100_000, 500_000),
  point('2026-02-01', 9_300_000, 900_000),
]

const worthNow = (fields: Partial<NetWorth> = {}): NetWorth => ({
  ...point('', 9_600_000, 600_000),
  history: HISTORY,
  historyStart: '2025-01-10',
  estimatedBefore: '2025-12-01',
  leftOut: [],
  ...fields,
})

const SAVED: Partial<RetirementInput> = {
  retirementCents: 9_000_000,
  usualMonthlySpendingCents: 500_000,
  pensions: [],
  paystubKnown: false,
}

const retirement = (fields: Partial<RetirementInput> = {}, birthYear: number | null = 1986) => ({
  ...retirementOf({ ...SAVED, ...fields }, { birthYear }),
  asOf: '2026-08-10',
})

const month = (start: string, incomeCents: number, spentCents: number, current = false) => ({
  start,
  end: start,
  current,
  incomeCents,
  spentCents,
  unfiledInCents: 0,
  categories: [],
})

const totals = (fields = {}) => ({
  firstTransactionDate: '2025-01-10',
  months: [
    month('2026-06-01', 600_000, 700_000),
    month('2026-07-01', 600_000, 550_000),
    month('2026-08-01', 300_000, 100_000, true),
  ],
  usual: { payCents: 600_000, spentCents: 570_000, keptCents: 30_000, payEstimated: false },
  ...fields,
})

const ACCOUNTS = [
  account({ id: 'cash', name: 'Checking', subtype: 'checking', balanceCents: 600_000 }),
  account({ id: 'card', name: 'Travel card', type: 'credit', balanceCents: 600_000 }),
]

async function openWealth(handlers: Handlers = {}, overrides = {}) {
  const server = planServer(
    {
      get_net_worth: () => worthNow(),
      project_retirement: () => retirement(),
      get_horizon: () => exampleHorizon({ ahead: null }),
      list_accounts: () => ACCOUNTS,
      get_monthly_totals: () => totals(),
      list_alerts: () => [],
      ...handlers,
    },
    overrides,
  )
  renderSignedIn(<WealthPage />, { route: '/wealth' })
  const heading = await screen.findByRole('heading', { level: 1 })
  return { server, heading }
}

const why = () => document.querySelector('.hz-why')!
const readout = () => screen.getByRole('region', { name: 'Where things stand' })
const ahead = () => screen.getByRole('region', { name: 'What it could become' })
const ageMark = () => screen.getByRole('slider', { name: 'The age you stop working' })
const press = (key: string, times = 1) => {
  for (let i = 0; i < times; i++) fireEvent.keyDown(ageMark(), { key })
}
const move = (name: string | RegExp, value: number) =>
  fireEvent.change(screen.getByRole('slider', { name }), { target: { value: String(value) } })

describe('the answer', () => {
  it('says what the owner is worth, how a year changed it, and why', async () => {
    const { heading } = await openWealth()
    expect(heading).toHaveTextContent('You’re worth $90,000, $4,000 more than in Aug 2025')
    expect(why()).toHaveTextContent('You own $5,000 more and owe $1,000 more.')
  })

  it.each([
    [{ assetsCents: 9_000_000, netWorthCents: 8_400_000 }, '$2,000 less than in Aug 2025'],
    [{ assetsCents: 9_200_000, netWorthCents: 8_600_000 }, 'the same as in Aug 2025'],
  ])('says so when it fell or stood still', async (fields, words) => {
    const { heading } = await openWealth({ get_net_worth: () => worthNow(fields) })
    expect(heading).toHaveTextContent(words)
  })

  it('says which loan it leaves out, with the way to add it below', async () => {
    const boat = { billId: 'boat', name: 'Boat loan', monthlyCents: 21_000, isLoan: true }
    await openWealth({ get_net_worth: () => worthNow({ leftOut: [boat] }) })
    expect(why()).toHaveTextContent('This leaves out what’s left on Boat loan.')
    const card = await screen.findByRole('region', { name: 'Not counted yet' })
    expect(within(card).getByRole('button', { name: 'Add what’s left' })).toBeVisible()
  })

  it('is plain when more is owed than owned, and says what did not change', async () => {
    const fields = { assetsCents: 9_100_000, liabilitiesCents: 9_900_000, netWorthCents: -800_000 }
    const { heading } = await openWealth({ get_net_worth: () => worthNow(fields) })
    expect(heading).toHaveTextContent('You owe $8,000 more than you own')
    expect(why()).toHaveTextContent('You own the same and owe $94,000 more.')
  })

  it('shortens a figure from a million up, so three fit side by side', async () => {
    const fields = { assetsCents: 123_456_700, netWorthCents: 99_999_900 }
    await openWealth({ get_net_worth: () => worthNow(fields) })
    expect(readout()).toHaveTextContent('You own$1.2MYou owe$6,000You’re worth$999,999')
  })

  it('says only what it is worth with no days behind it', async () => {
    const { heading } = await openWealth({ get_net_worth: () => worthNow({ history: [] }) })
    expect(heading.textContent).toBe('You’re worth $90,000')
    expect(screen.queryByRole('region', { name: 'How you got here' })).toBeNull()
  })

  it.each(['get_net_worth', 'project_retirement'])(
    'says why when %s has no answer',
    async (read) => {
      fakeServer(
        {
          get_net_worth: () => worthNow(),
          project_retirement: () => retirement(),
          list_alerts: () => [],
        },
        { [`/api/actions/${read}`]: failing('No answer.') },
      )
      renderSignedIn(<WealthPage />, { route: '/wealth' })
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Leeway couldn’t read what you’re worth just now. No answer.',
      )
    },
  )
})

describe('the way here', () => {
  it('shows today until a day is picked, and how that day compares', async () => {
    await openWealth()
    expect(readout()).toHaveTextContent('TodayYou own$96,000You owe$6,000You’re worth$90,000')
    move('Net worth, day by day', 210)
    expect(readout()).toHaveTextContent('Aug 1, 2025')
    expect(readout()).toHaveTextContent(
      'Today it is $4,000 more. Worked out from your transactions.',
    )
    move('Net worth, day by day', 400)
    expect(readout()).toHaveTextContent('Feb 1, 2026')
    expect(readout()).toHaveTextContent('Today it is $6,000 more.')
    expect(readout()).not.toHaveTextContent('Worked out')
    move('Net worth, day by day', 577)
    expect(readout()).toHaveTextContent('The same as today.')
  })

  it('follows a pointer over either picture', async () => {
    await openWealth()
    const at = (name: string, clientX: number) =>
      fireEvent.pointerMove(screen.getByRole('group', { name }), { clientX })
    at('Net worth, day by day', 0)
    expect(readout()).toHaveTextContent('Jan 10, 2025')
    at('Your savings, year by year', 0)
    expect(readout()).toHaveTextContent('At age 40')
  })

  it('names the most and the least it has been, and says when that day was worth more', async () => {
    const fields = { assetsCents: 8_800_000, netWorthCents: 8_200_000, estimatedBefore: null }
    await openWealth({ get_net_worth: () => worthNow(fields) })
    const here = screen.getByRole('region', { name: 'How you got here' })
    expect(here).toHaveTextContent('Most $86,000')
    expect(here).toHaveTextContent('Least $82,000')
    expect(here).toHaveTextContent('Owed, at most $9,000')
    move('Net worth, day by day', 210)
    expect(readout()).toHaveTextContent('Today it is $4,000 less.')
  })
})

describe('the years ahead', () => {
  it('shows a range at any age, to the age work stops', async () => {
    await openWealth()
    move('Your savings, year by year', 0)
    expect(readout()).toHaveTextContent('At age 40Slow$90,000Middle$90,000Strong$90,000')
    move('Your savings, year by year', 32)
    expect(readout()).toHaveTextContent('At age 65')
  })

  it('follows the age as it is moved, and keeps it only on a press', async () => {
    const { server } = await openWealth()
    expect(ageMark()).toHaveAttribute('aria-valuenow', '65')
    expect(screen.queryByRole('button', { name: /^Plan to stop/ })).toBeNull()
    press('a')
    press('ArrowRight')
    press('ArrowLeft', 6)
    expect(ageMark()).toHaveAttribute('aria-valuenow', '60')
    expect(readout()).toHaveTextContent('At age 60')
    expect(ahead()).toHaveTextContent('From age 60 it could pay you about')
    expect(server.actions('update_settings')).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'Plan to stop at 60' }))
    expect(server.actions('update_settings')).toEqual([{ retirement: { retirementAge: 60 } }])
  })

  it('says when a pension starts only after the age tried', async () => {
    const paid = pension({ statementBenefitMonthlyCents: 150_000, benefitAge: 60 })
    await openWealth({ project_retirement: () => retirement({ pensions: [paid] }) })
    press('ArrowLeft', 7)
    expect(ahead()).toHaveTextContent('Your pension adds about $1,500 from age 60.')
  })

  it('follows a finger, and lets go with it', async () => {
    await openWealth()
    const mark = ageMark()
    fireEvent.pointerMove(mark, { clientX: 500 })
    expect(mark).toHaveAttribute('aria-valuenow', '65')
    fireEvent.pointerDown(mark, { clientX: 300, pointerId: 1 })
    fireEvent.pointerMove(mark, { clientX: 0 })
    expect(Number(mark.getAttribute('aria-valuenow'))).toBeLessThan(50)
    fireEvent.pointerMove(mark, { clientX: 2_000 })
    expect(mark).toHaveAttribute('aria-valuenow', '72')
    fireEvent.pointerUp(mark)
    fireEvent.pointerMove(mark, { clientX: 0 })
    expect(mark).toHaveAttribute('aria-valuenow', '72')
  })

  it('says what putting in more leads to', async () => {
    await openWealth()
    expect(why()).toHaveTextContent('Left to grow, your savings could reach about')
    move(/^Put in/, 20_000)
    expect(why()).toHaveTextContent('With $200 more a month, your savings could reach about')
    expect(screen.getByRole('region', { name: 'What $200 a month becomes by 65' })).toBeVisible()
  })

  it('adds the plan’s free money once the list is done', async () => {
    await openWealth({ get_horizon: () => exampleHorizon() })
    await waitFor(() =>
      expect(why()).toHaveTextContent('if your free money joins them once your list is done'),
    )
    expect(ahead()).toHaveTextContent('Your free money, once your list is done')
  })

  it('says when work could be a choice, and how much sooner putting in more makes it', async () => {
    await openWealth()
    const age = () => Number(/choice at about (\d+)/.exec(ahead().textContent)?.[1])
    move(/^Put in/, 100_000)
    const withLess = age()
    move(/^Put in/, 150_000)
    expect(age()).toBeLessThan(withLess)
    expect(within(ahead()).getByRole('link', { name: 'See what moves it' })).toHaveAttribute(
      'href',
      '/wealth/retirement',
    )
  })

  it('asks for what pay puts in, where it matters', async () => {
    await openWealth()
    expect(ahead()).toHaveTextContent('You live on about $5,000 a month now.')
    expect(
      within(ahead()).getByRole('link', { name: 'Add your pension or paystub' }),
    ).toHaveAttribute('href', '/wealth/retirement')
  })

  it('counts a pension, and the income the owner wants', async () => {
    const view = retirementOf(
      { ...SAVED, pensions: [pension({ statementBenefitMonthlyCents: 200_000 })] },
      { birthYear: 1986, targetMonthlyIncomeCents: 450_000 },
    )
    await openWealth({ project_retirement: () => ({ ...view, asOf: '2026-08-10' }) })
    expect(ahead()).toHaveTextContent('$2,000 of it from your pension')
    expect(ahead()).toHaveTextContent('You want $4,500.')
    expect(ahead()).toHaveTextContent('Social Security isn’t counted.')
    expect(within(ahead()).queryByRole('link', { name: /paystub/ })).toBeNull()
  })

  it('leaves the comparison out while spending is not known', async () => {
    await openWealth({ project_retirement: () => retirement({ usualMonthlySpendingCents: null }) })
    expect(ahead()).not.toHaveTextContent('You spend')
  })

  it('asks for the birth year when it has none', async () => {
    await openWealth({ project_retirement: () => retirement({}, null) })
    expect(ahead()).toHaveTextContent('Your birth year is all it needs to look ahead.')
    expect(within(ahead()).getByRole('textbox')).toBeVisible()
    expect(screen.queryByRole('region', { name: /a month becomes/ })).toBeNull()
  })
})

describe('what waiting costs', () => {
  it('compares starting now with starting later', async () => {
    await openWealth()
    const waiting = screen.getByRole('region', { name: 'What $100 a month becomes by 65' })
    expect(waiting).toHaveTextContent(
      'Waiting 5 years keeps $6,000 in your pocket and costs you about',
    )
    expect(within(waiting).getAllByRole('listitem')[0]).toHaveTextContent('Start now')
  })

  it('is left out with too few years to compare', async () => {
    await openWealth()
    press('ArrowLeft', 21)
    expect(screen.queryByRole('region', { name: /a month becomes/ })).toBeNull()
  })
})

describe('what it is made of', () => {
  it('lists each account under what its money is for, and opens its page', async () => {
    await openWealth()
    const cash = await screen.findByRole('region', { name: 'Cash' })
    expect(cash).toHaveTextContent('$6,000')
    expect(within(cash).getByRole('link', { name: /Checking/ })).toHaveAttribute(
      'href',
      '/accounts/cash',
    )
    expect(screen.getByRole('region', { name: 'Owed' })).toHaveTextContent('Travel card')
  })

  it('is left out with no accounts', async () => {
    await openWealth({ list_accounts: () => [] })
    await screen.findByRole('region', { name: 'What each month left you' })
    expect(screen.queryByRole('region', { name: 'What it’s made of' })).toBeNull()
  })
})

describe('what each month left', () => {
  const kept = () => screen.findByRole('region', { name: 'What each month left you' })

  it('says what a usual month leaves, and each month either way', async () => {
    await openWealth()
    expect(await kept()).toHaveTextContent('brings in $6,000 and spends $5,700, so it leaves $300.')
    const months = within(await kept()).getAllByRole('listitem')
    expect(months.map((one) => [one.className, one.textContent])).toEqual([
      ['hz-owe', 'Jun 2026−$1,000'],
      ['hz-save', 'Jul 2026$500'],
      ['hz-save', 'Aug 2026 so far$2,000'],
    ])
  })

  it('says how far a usual month runs short, or nothing while it is not known', async () => {
    const usual = {
      payCents: 600_000,
      spentCents: 620_000,
      keptCents: -20_000,
      payEstimated: false,
    }
    await openWealth({ get_monthly_totals: () => totals({ usual }) })
    expect(await kept()).toHaveTextContent('so it runs $200 short.')
  })

  it('is plain before there is a usual month, and left out before any month', async () => {
    await openWealth({ get_monthly_totals: () => totals({ usual: null }) })
    expect(await kept()).toHaveTextContent('Money in, less money out.')
  })

  it('is left out before any month is known', async () => {
    await openWealth({ get_monthly_totals: () => totals({ months: [] }) })
    await screen.findByRole('region', { name: 'Cash' })
    expect(screen.queryByRole('region', { name: 'What each month left you' })).toBeNull()
  })
})

describe('what the picture is built from', () => {
  it('holds what is entered by hand and the savings, and leaves retirement’s own to its page', async () => {
    await openWealth()
    const cards = within(screen.getByRole('region', { name: 'What it is built from' }))
    for (const name of ['Entered by you', 'Savings rate']) {
      expect(await cards.findByRole('region', { name })).toBeVisible()
    }
    expect(cards.queryByRole('region', { name: 'Pensions' })).toBeNull()
  })
})
