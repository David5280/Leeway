// Stand-ins for the browser tests of "Are your cards going down?": only a card
// a bank feeds has the history it reads, and no bank is linked in these tests.

import { expect, type Page } from '@playwright/test'
import type { CardDirection } from '../server/src/domain/cardDirection'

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

/** Answers the read with the long direction, so nothing is stored. */
export async function fakeCardDirection(page: Page): Promise<void> {
  await page.route('**/api/actions/get_card_direction', (route) =>
    route.fulfill({ json: { result: LONG_DIRECTION } }),
  )
}

/** Waits for the card, so the layout is never checked before it shows. */
export async function seeCardDirection(page: Page): Promise<void> {
  const card = page.getByRole('region', { name: 'Are your cards going down?' })
  await expect(card).toContainText('What turns it around')
}
