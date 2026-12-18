// Wealth's sections, broadest first: net worth (its trend, what it is made
// of, the things you enter by hand and how much you save), then retirement.
// Debts and their payoff are under Plan, beside the card plan each paycheck
// follows.

import type { Sections } from '../../components/shell/sections'
import { paths, SCREEN_ROUTES } from '../../routes'

export const WEALTH_SECTIONS: Sections = {
  label: 'Wealth',
  list: [
    { to: paths.wealth(), label: 'Net worth', icon: 'overview', path: SCREEN_ROUTES.wealth },
    {
      to: paths.retirement(),
      label: 'Retirement',
      icon: 'sunrise',
      path: SCREEN_ROUTES.retirement,
    },
  ],
}
