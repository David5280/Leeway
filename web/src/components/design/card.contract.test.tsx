// The card contract (Card.tsx), checked on the screens that promise it: with
// real-looking data on Home (every widget shown), Wealth, an account's page,
// Activity, Payday's cash until payday and cash that could earn more, every
// card is a drill-down that opens its math, a link to its own page, or
// static for a stated reason other than "pending".

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkIdleCash } from '../../lib/idleCash'
import { settingsSchema } from '../../../../server/src/domain/settings'
import type { Settings } from '../../api/client'
import { AccountDetail } from '../../pages/AccountDetail'
import { Overview } from '../../pages/Overview'
import { forecastOf, ITEMS } from '../../test/calendar'
import { IdleCashCard } from '../../pages/plan/IdleCash'
import { CashFlowCard } from '../../pages/plan/CashFlow'
import { Transactions } from '../../pages/Transactions'
import { Wealth } from '../../pages/Wealth'
import { paths, SCREEN_ROUTES } from '../../routes'
import { everyAccount } from '../../test/accounts'
import { planLimit } from '../../test/limit'
import {
  accountsViewFor,
  alertsFor,
  budgetFor,
  category,
  fakeServer,
  renderSignedIn,
  settings,
  settingsHandlers,
  transaction,
} from '../../test/fake'
import { bill, cashFlow, debtPlans, goal, series } from '../../test/planning'
import { WIDGET_LIBRARY, type WidgetType } from '../../widgets/library'
import { STATIC_REASONS } from './Card'
import { worthPoint } from '../../test/worth'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const groceries = category('Groceries', { budgetCents: 60000 })
const dining = category('Dining', { budgetCents: 20000 })
const categories = [groceries, dining]
const [checking, savings] = everyAccount
const charges = [
  transaction({
    id: 't1',
    date: '2026-11-16',
    name: 'COSTCO #12',
    amountCents: 8450,
    accountId: checking!.id,
    categoryId: groceries.id,
  }),
  transaction({ id: 't2', date: '2026-11-15', name: 'SWEET COW', amountCents: 900 }),
  transaction({ id: 't3', date: '2026-11-15', name: 'Payroll', amountCents: -250000 }),
]
const budget = budgetFor(categories, [
  { categoryId: groceries.id, amountCents: 24000 },
  { categoryId: dining.id, amountCents: 9000 },
])
const debt = {
  id: 'debt',
  name: 'Rewards card',
  type: 'credit' as const,
  balanceCents: 200000,
  aprBps: 2499,
  minimumCents: 6000,
}

/** Every widget the Overview can draw, shown but for the tab cards the tab row draws. */
const everyWidget: Settings = settingsSchema.parse({
  ...settings,
  dashboard: {
    widgets: (Object.keys(WIDGET_LIBRARY) as WidgetType[]).map((type) => ({
      type,
      visible: !['cash-flow', 'pace', 'goals', 'net-worth'].includes(type),
    })),
  },
})

/** A server with something to show in every card on every screen checked here. */
function serve() {
  return fakeServer({
    ...settingsHandlers(everyWidget),
    get_budget: () => budget,
    list_categories: () => categories,
    list_connections: () => [
      {
        id: 'bank',
        provider: 'plaid',
        institutionName: 'First Bank',
        status: 'active',
        lastSyncedAt: '2026-11-17T17:00:00Z',
        lastError: null,
        accountCount: 3,
      },
    ],
    list_rules: () => [],
    get_summary: () => ({
      headline: "You're on track.",
      points: [],
      writtenBy: 'Leeway',
      writtenAt: '2026-11-17T18:00:00Z',
      ai: 'off',
    }),
    get_spending_limit: () => planLimit([20_000, 34_000]),
    get_spending_pace: () => ({
      start: '2026-11-01',
      end: '2026-11-30',
      days: 30,
      categoryIds: [groceries.id, dining.id],
      budgetCents: 80000,
      cumulative: Array.from({ length: 17 }, (_, day) => ({
        date: `2026-11-${String(day + 1).padStart(2, '0')}`,
        cents: (day + 1) * 2000,
      })),
      projectedCents: 60000,
    }),
    get_trends: () =>
      [-2, -1, 0].map((offset) => ({
        offset,
        start: `2026-${String(11 + offset).padStart(2, '0')}-01`,
        end: `2026-${String(11 + offset).padStart(2, '0')}-28`,
        days: 28,
        spentCents: 30000 + offset * 1000,
        incomeCents: 250000,
        categories: [{ categoryId: groceries.id, spentToDateCents: 20000 }],
      })),
    get_monthly_totals: () => ({
      firstTransactionDate: '2026-09-01',
      months: ['2026-09-01', '2026-10-01', '2026-11-01'].map((start, i) => ({
        start,
        end: start,
        current: i === 2,
        incomeCents: 250000,
        unfiledInCents: 0,
        spentCents: 180000,
        categories: [],
      })),
    }),
    list_transactions: () => ({ transactions: charges, total: charges.length }),
    list_accounts: () => everyAccount,
    list_recent_balances: () =>
      everyAccount.map((one) => ({
        accountId: one.id,
        balancesCents: Array.from({ length: 30 }, (_, day) => (one.balanceCents ?? 0) - day * 100),
      })),
    list_alerts: () => alertsFor(everyAccount),
    top_merchants: () => [
      { merchant: 'Costco', spentCents: 8450, count: 1 },
      { merchant: 'Sweet Cow', spentCents: 900, count: 1 },
    ],
    get_net_worth: () => ({
      assetsCents: 900000,
      liabilitiesCents: 200000,
      netWorthCents: 700000,
      history: [worthPoint('2026-01-01', 500000), worthPoint('2026-11-17', 700000)],
      leftOut: [],
    }),
    // Wealth's net worth: nothing entered by hand, and a usual month of saving.
    list_owned_and_owed: () => ({ owned: [], owed: [], ownedCents: 0, owedCents: 0 }),
    get_savings_rates: () => ({
      months: ['2026-09-01', '2026-10-01', '2026-11-01'].map((start, i) => ({
        start,
        current: i === 2,
        percent: 10,
        savedCents: 40000,
        payCents: 400000,
      })),
      usual: { percent: 10, savedMonthlyCents: 40000, payMonthlyCents: 400000 },
      targetPercent: null,
      note: 'Counts transfers your bank shows.',
      payEstimated: false,
    }),
    get_cash_flow: () => cashFlow(),
    // Checking well past what it needs before payday, so the card shows.
    get_idle_cash: () =>
      checkIdleCash({
        checkingCents: 800_000,
        cashKnown: true,
        billsCents: 180_000,
        cardsOwedCents: 62_830,
        dailySpendCents: 5_000,
        daysToSpend: 10,
        nextPayday: '2026-11-27',
        paydayKnown: true,
        overdrawn: false,
        tight: false,
      }),
    list_bills: () => ({
      bills: [bill({ name: 'Rent', amountCents: 180000, anchorDate: '2026-12-01' })],
      ended: [],
      cardPayments: [],
    }),
    list_goals: () => [
      goal({ name: 'Emergency fund', targetCents: 600000, accountId: savings!.id }),
    ],
    plan_debt_payoff: () => debtPlans([debt]),
    find_recurring: () => [series({ name: 'Netflix', key: 'netflix com' })],
    get_forecast: () => forecastOf(ITEMS),
    summarize_accounts: () =>
      accountsViewFor(everyAccount, {
        spending: [{ categoryId: groceries.id, name: 'Groceries', color: null, spentCents: 8450 }],
        recent: charges,
      }),
  })
}

const cards = () => Array.from(document.querySelectorAll<HTMLElement>('section.card'))

/** Waits for the screen to settle: nothing loading, and every card past its empty state. */
async function settled() {
  await waitFor(
    () => {
      expect(screen.queryByText(/Loading/)).not.toBeInTheDocument()
      expect(cards().filter((one) => one.dataset.static === 'empty')).toEqual([])
    },
    { timeout: 4000 },
  )
}

/**
 * Checks every card on the screen against the contract, opening each
 * drill-down to see its math. Returns how many of each kind it found.
 */
async function checkEveryCard() {
  await settled()
  const found = { drill: 0, to: 0, static: 0 }
  for (const one of cards()) {
    const name = one.getAttribute('aria-label') ?? one.textContent
    const press = one.querySelector<HTMLElement>(':scope > .card-press')
    if (press?.tagName === 'BUTTON') {
      found.drill += 1
      await userEvent.click(press)
      const sheet = screen.getByRole('dialog')
      expect(within(sheet).getByRole('region', { name: 'How it adds up' }), name!).toBeVisible()
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    } else if (press?.tagName === 'A') {
      found.to += 1
      expect(press.getAttribute('href'), name!).toMatch(/^\//)
    } else {
      found.static += 1
      const reason = one.dataset.static
      expect(Object.keys(STATIC_REASONS), name!).toContain(reason)
      expect(reason, `${name} may not wait for a later screen`).not.toBe('pending')
    }
  }
  return found
}

describe('every card on the redesigned screens keeps the card contract', () => {
  it('on the Overview, with every widget shown', async () => {
    serve()
    renderSignedIn(<Overview />, { settings: everyWidget })
    await waitFor(() =>
      within(screen.getByRole('region', { name: 'Top merchants' })).getByRole('link'),
    )
    // Leeway opens its math; the bills, the activity, the row's four tab cards and the three
    // shortcuts open their pages. The accounts' rows each open a page; the summary is words.
    expect(await checkEveryCard()).toEqual({ drill: 1, to: 9, static: 2 })
  })

  it('on Wealth', async () => {
    serve()
    renderSignedIn(<Wealth />, { route: paths.wealth() })
    await screen.findByRole('region', { name: 'Net worth over time' })
    expect((await checkEveryCard()).drill).toBeGreaterThan(0)
  })

  it("on an account's own page", async () => {
    serve()
    renderSignedIn(
      <Routes>
        <Route path={SCREEN_ROUTES.account} element={<AccountDetail />} />
      </Routes>,
      { route: paths.account(checking!.id) },
    )
    await screen.findByRole('heading', { name: checking!.name })
    expect((await checkEveryCard()).drill).toBeGreaterThan(0)
  })

  it('on Activity', async () => {
    serve()
    renderSignedIn(<Transactions />, { route: paths.activity() })
    await screen.findByRole('region', { name: 'Spent this month' })
    expect((await checkEveryCard()).drill).toBeGreaterThan(0)
  })

  it("on Payday's cash until payday", async () => {
    serve()
    renderSignedIn(<CashFlowCard />, { route: paths.plan() })
    await screen.findByText(/in checking/)
    expect((await checkEveryCard()).drill).toBe(1)
  })

  it('on cash that could earn more', async () => {
    serve()
    renderSignedIn(<IdleCashCard />, { route: paths.wealth() })
    await screen.findByRole('button', { name: /Cash that could earn more/ })
    expect((await checkEveryCard()).drill).toBe(1)
  })
})
