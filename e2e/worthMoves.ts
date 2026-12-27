// What moved net worth, which takes two weeks of investments and the seeded
// data has a day: every part moved, by amounts as long as they get.

import { expect, type Page } from '@playwright/test'

const moves = {
  ...{ since: '2025-12-28', beforeCents: 111_222_300, nowCents: 122_333_400 },
  ...{ marketCents: 10_222_300, addedCents: 1_200_000, cashCents: 2_100_000 },
  ...{ owedCents: -4_411_200, otherCents: 2_000_000, unseenDeposits: true },
}

export async function fakeWorthMoves(page: Page): Promise<void> {
  await page.route('**/api/actions/get_worth_moves', (route) =>
    route.fulfill({ json: { result: moves } }),
  )
}

export async function seeWorthMoves(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: 'What moved it' })).toContainText(
    'The market added',
  )
}
