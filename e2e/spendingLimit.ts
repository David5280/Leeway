// A stand-in for spending past the paycheck plan: the plan is kept on a linked
// bank's payday, and none is in these tests.

import { expect, type Page } from '@playwright/test'
import { planLimit } from '../web/src/test/limit'
import { LONG } from './seed'

/** Far past a large plan, most of it on one category with a long name. */
const PAST = planLimit([4_500_000, 9_876_543, 12_345_678], {
  limitCents: 7_654_321,
  projectedCents: 23_456_789,
  parts: [
    { categoryId: 'streaming', name: LONG.category, color: '#3987E5', cents: 8_765_432 },
    { categoryId: null, name: 'Not sorted yet', color: null, cents: 3_580_246 },
  ],
})

/** Answers the spending limit with that, so nothing is stored. */
export async function fakePastLimit(page: Page): Promise<void> {
  await page.route('**/api/actions/get_spending_limit', (route) =>
    route.fulfill({ json: { result: PAST } }),
  )
}

/** The limit's lead on Spending, named for the paycheck. */
export const limitLead = (page: Page) => page.getByRole('region', { name: 'Spent this paycheck' })

/** Waits for the lead, so the layout is never checked before it shows. */
export async function seePastLimit(page: Page): Promise<void> {
  await expect(limitLead(page)).toContainText('past it')
}
