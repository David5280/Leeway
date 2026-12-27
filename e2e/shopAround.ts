// Steady costs another company sells too, which the seeded data lacks: a long
// name whose price rose, so its words and its bars have the least room.

import { expect, type Page } from '@playwright/test'

const payments = Array.from({ length: 13 }, (_, i) => ({
  date: `${i === 0 ? 2025 : 2026}-${`${i || 12}`.padStart(2, '0')}-03`,
  amountCents: i < 6 ? 122_536 : 132_985,
}))

const insurance = {
  ...{ key: 'renters', name: 'Renters insurance with the extra coverage for bikes and cameras' },
  ...{ kind: 'insurance', monthlyCents: 132_985, beforeMonthlyCents: 122_536 },
  ...{ yearlyCents: 1_595_820, payments },
}

export async function fakeShopAround(page: Page): Promise<void> {
  await page.route('**/api/actions/get_shop_around', (route) =>
    route.fulfill({ json: { result: [insurance] } }),
  )
}

export async function seeShopAround(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: 'Worth shopping around' })).toContainText('10% off')
}
