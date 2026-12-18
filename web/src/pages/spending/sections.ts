// Spending's sections, broadest first: this period (how it is going, where
// it lands and every budget), then every transaction with spending period by
// period, then bills and subscriptions with what is due before payday and the
// weeks ahead. The budget period on screen (?period=) carries over to the
// sections that show one, so stepping between them keeps the same period.

import { useMemo } from 'react'
import type { Sections } from '../../components/shell/sections'
import { useApp } from '../../lib/app'
import { periodWord } from '../../lib/format'
import { paths, SCREEN_ROUTES } from '../../routes'
import { useSpendingPeriod } from './period'

/** Spending's sections, each on the period `period` where it shows one, `word` naming the period. */
export function spendingSections(period: number, word: string): Sections {
  return {
    label: 'Spending',
    list: [
      {
        to: paths.spending(period),
        label: `This ${word}`,
        icon: 'overview',
        path: SCREEN_ROUTES.spending,
      },
      {
        to: paths.overTime(period),
        label: 'Activity',
        icon: 'activity',
        path: SCREEN_ROUTES.activity,
        deeper: true,
      },
      {
        to: paths.bills(),
        label: 'Bills and ahead',
        icon: 'receipt',
        path: SCREEN_ROUTES.bills,
      },
    ],
  }
}

/** Spending's sections on the period in the address, the same list until the period changes. */
export function useSpendingSections(): Sections {
  const [period] = useSpendingPeriod()
  const word = periodWord(useApp().settings.period.kind)
  return useMemo(() => spendingSections(period, word), [period, word])
}
