// Plan's sections, broadest first: the overview (this paycheck, cash until
// payday and the goals it feeds), then paying off the cards, the pay that
// starts it all, and the six weeks ahead, the most specific.

import type { Sections } from '../../components/shell/sections'
import { paths, SCREEN_ROUTES } from '../../routes'

export const PLAN_SECTIONS: Sections = {
  label: 'Plan',
  list: [
    { to: paths.plan(), label: 'Overview', icon: 'overview', path: SCREEN_ROUTES.plan },
    { to: paths.cardPayoff(), label: 'Cards', icon: 'card', path: SCREEN_ROUTES.cardPayoff },
    { to: paths.pay(), label: 'Your pay', icon: 'moneyIn', path: SCREEN_ROUTES.pay },
    {
      to: paths.sixWeeks(),
      label: 'Six weeks',
      icon: 'calendar',
      path: SCREEN_ROUTES.sixWeeks,
    },
  ],
}
