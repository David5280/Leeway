// Plan's sections, broadest first: the overview (this paycheck, cash until
// payday and the goals it feeds), then paying off the cards and loans, and
// the pay that starts it all. The six weeks ahead are on Spending's Forecast.

import type { Sections } from '../../components/shell/sections'
import { paths, SCREEN_ROUTES } from '../../routes'

export const PLAN_SECTIONS: Sections = {
  label: 'Plan',
  list: [
    { to: paths.plan(), label: 'Overview', icon: 'overview', path: SCREEN_ROUTES.plan },
    { to: paths.cardPayoff(), label: 'Debts', icon: 'loan', path: SCREEN_ROUTES.cardPayoff },
    { to: paths.pay(), label: 'Your pay', icon: 'moneyIn', path: SCREEN_ROUTES.pay },
  ],
}
