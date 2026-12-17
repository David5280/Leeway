// Wealth's sections, broadest first: the overview (net worth, its trend and
// what it is made of), how much you save (with cash that could earn more),
// retirement, then the things you enter by hand. Debts and their payoff are
// under Plan, beside the card plan each paycheck follows.

import type { Sections } from '../../components/shell/sections'
import { paths, SCREEN_ROUTES } from '../../routes'

export const WEALTH_SECTIONS: Sections = {
  label: 'Wealth',
  list: [
    { to: paths.wealth(), label: 'Overview', icon: 'overview', path: SCREEN_ROUTES.wealth },
    { to: paths.savings(), label: 'Saving', icon: 'growth', path: SCREEN_ROUTES.savings },
    {
      to: paths.retirement(),
      label: 'Retirement',
      icon: 'sunrise',
      path: SCREEN_ROUTES.retirement,
    },
    { to: paths.owned(), label: 'Own and owe', icon: 'wallet', path: SCREEN_ROUTES.owned },
  ],
}
