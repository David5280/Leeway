// The Spending tab's fake server and render, shared by its tests: a budget,
// the stored categories, and quiet answers for the sections around them
// (no bills tracked, unless a test says otherwise).

import { Route, Routes, useLocation } from 'react-router-dom'
import type { Budget, Category } from '../api/client'
import { Spending } from '../pages/Spending'
import { budgetFor, category, fakeServer, renderSignedIn, type Handlers } from './fake'
import { budgetLimit } from './limit'

/** Budgeted at $600 a month, with $240 of it spent unless a test says otherwise. */
export const groceries = category('Groceries', { budgetCents: 60000 })

/** A pace with no category to follow, as a fresh install's would be. */
export const NO_PACE = {
  start: '2026-11-01',
  end: '2026-11-30',
  days: 30,
  categoryIds: [],
  budgetCents: 0,
  cumulative: [],
  projectedCents: 0,
}

/** No bills tracked, as a fresh install has. */
export const NO_BILLS = {
  bills: [],
  monthlyCents: 0,
  subscriptionsMonthlyCents: 0,
  ended: [],
  cardPayments: [],
}

/** The server for Spending, with groceries budgeted unless a test says otherwise. */
export function serveSpending(
  list: Category[] = [groceries],
  extra: Handlers = {},
  routes: Record<string, () => Response> = {},
) {
  const readBudget =
    extra.get_budget ?? (() => budgetFor(list, [{ categoryId: groceries.id, amountCents: 24000 }]))
  return fakeServer(
    {
      get_budget: readBudget,
      get_spending_limit: () => budgetLimit(readBudget({ offset: 0 }) as Budget),
      list_categories: () => list,
      get_spending_pace: () => NO_PACE,
      list_transactions: () => ({ transactions: [], total: 0 }),
      list_bills: () => NO_BILLS,
      get_trends: () => [],
      top_merchants: () => [],
      ...extra,
    },
    routes,
  )
}

/** Shows where the app went after leaving Spending. */
function Landed() {
  const { pathname, search } = useLocation()
  return <p>Landed on {pathname + search}</p>
}

/** Spending at its address (or `route`), with every page it links to as a landing. */
export function renderSpending(route = '/spending') {
  return renderSignedIn(
    <Routes>
      <Route path="/spending" element={<Spending />} />
      <Route path="/spending/*" element={<Landed />} />
    </Routes>,
    { route },
  )
}
