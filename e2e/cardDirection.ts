// Stand-ins for the browser tests of "Are your cards going down?" and "What to
// pay with": only a card a bank feeds has the history and statement they read,
// and no bank is linked in these tests.

import { expect, type Page } from '@playwright/test'
import type { CardDirection } from '../server/src/domain/cardDirection'
import type { PayWith } from '../server/src/domain/payWith'

/** A paycheck that is over, with what went on the cards in it and what was paid. */
const period = (start: string, end: string, chargedCents: number, paidCents: number) => ({
  start,
  end,
  current: false,
  chargedCents,
  paidCents,
})

/** Four paychecks with amounts as long as the rows should ever hold. */
const LONG_DIRECTION: CardDirection = {
  owedCents: 12_000_000,
  startedCents: 9_000_000,
  changeCents: 3_000_000,
  periods: [
    period('2026-10-02', '2026-10-16', 2_500_000, 0),
    period('2026-10-16', '2026-10-30', 1_500_000, 2_600_000),
    period('2026-10-30', '2026-11-13', 1_600_000, 10_000),
    { ...period('2026-11-13', '2026-11-27', 1_400_000, 1_390_000), current: true },
  ],
  room: {
    next: true,
    payday: '2026-11-27',
    until: '2026-12-11',
    paysCents: 2_000_000,
    chargedCents: 0,
    interestCents: 100_000,
    roomCents: 1_900_000,
  },
}

/** One card that charges on new purchases and one that does not, with names as long as a bank's. */
const LONG_WAYS: PayWith = {
  charging: [
    {
      accountId: 'charging',
      name: 'Northwest Mountain Rewards Preferred Card',
      aprPercent: 29.99,
      perHundredCents: 250,
      monthlyCents: 1_250_000,
      yearlyCents: 187_440,
    },
  ],
  free: [
    {
      accountId: 'free',
      name: 'Everyday Unlimited Cash Back Signature Card',
      monthlyCents: 640_000,
      statementCents: 1_234_567,
      payBy: '2026-12-14',
    },
  ],
  checking: true,
  yearlyCents: 187_440,
}

/** Answers both reads with the longest they hold, so nothing is stored. */
export async function fakeCardDirection(page: Page): Promise<void> {
  await page.route('**/api/actions/get_pay_with', (route) =>
    route.fulfill({ json: { result: LONG_WAYS } }),
  )
  await page.route('**/api/actions/get_card_direction', (route) =>
    route.fulfill({ json: { result: LONG_DIRECTION } }),
  )
}

/** Waits for the answer, so the layout is never checked before it shows. */
export async function seeCardDirection(page: Page): Promise<void> {
  const card = page.getByRole('region', { name: 'Are your cards going down?' })
  await expect(card).toContainText('What turns it around')
}
