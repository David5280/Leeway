// Plan's sections, broadest first: your plan (this paycheck, your pay and
// the goals it feeds), then paying off the cards and loans. Bills, with cash
// until payday and the six weeks ahead, are on Spending's Bills and ahead.

import type { Sections } from '../../components/shell/sections'
import { paths, SCREEN_ROUTES } from '../../routes'

export const PLAN_SECTIONS: Sections = {
  label: 'Plan',
  list: [
    { to: paths.plan(), label: 'Your plan', icon: 'overview', path: SCREEN_ROUTES.plan },
    { to: paths.cardPayoff(), label: 'Debts', icon: 'loan', path: SCREEN_ROUTES.cardPayoff },
  ],
}
