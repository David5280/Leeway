// Spending's sections, broadest first: the overview, every transaction, the
// budgets, the bills, the subscriptions, where this period lands, then
// spending over time and the top merchants. The
// budget period on screen (?period=) carries over to the sections that show
// one, so stepping between them keeps the same period.

import { useMemo } from 'react'
import type { Sections } from '../../components/shell/sections'
import { paths, SCREEN_ROUTES } from '../../routes'
import { useSpendingPeriod } from './period'

/** Spending's sections, each on the period `period` where it shows one. */
export function spendingSections(period: number): Sections {
  return {
    label: 'Spending',
    list: [
      {
        to: paths.spending(period),
        label: 'Overview',
        icon: 'overview',
        path: SCREEN_ROUTES.spending,
      },
      {
        to: paths.activity(),
        label: 'Activity',
        icon: 'activity',
        path: SCREEN_ROUTES.activity,
        deeper: true,
      },
      {
        to: paths.budgets(period),
        label: 'Budgets',
        icon: 'budgets',
        path: SCREEN_ROUTES.budgets,
      },
      { to: paths.bills(), label: 'Bills', icon: 'receipt', path: SCREEN_ROUTES.bills },
      {
        to: paths.subscriptions(),
        label: 'Subscriptions',
        icon: 'repeat',
        path: SCREEN_ROUTES.subscriptions,
      },
      { to: paths.forecast(), label: 'Forecast', icon: 'pace', path: SCREEN_ROUTES.forecast },
      {
        to: paths.spendingOverTime(period),
        label: 'Over time',
        icon: 'growth',
        path: SCREEN_ROUTES.spendingOverTime,
      },
      {
        to: paths.topMerchants(period),
        label: 'Merchants',
        icon: 'tag',
        path: SCREEN_ROUTES.topMerchants,
      },
    ],
  }
}

/** Spending's sections on the period in the address, the same list until the period changes. */
export function useSpendingSections(): Sections {
  const [period] = useSpendingPeriod()
  return useMemo(() => spendingSections(period), [period])
}
