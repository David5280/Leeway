// Stand-ins for the browser tests of "Why this much to each card": a paycheck
// plan with card statements needs a linked bank, and none is in these tests.

import { expect, type Page } from '@playwright/test'
import { CLEARED, LATE, PART } from '../web/src/test/cardShares'
import { playbookOf, SPLIT } from '../web/src/test/playbook'
import { LONG } from './seed'

/** One card paid whole, one in part with a long name and amounts, and one whose statement came late. */
const CARDS = [
  CLEARED,
  {
    ...PART,
    name: LONG.account,
    amountCents: 1_234_567,
    owedCents: 9_876_543,
    leftCents: 8_641_976,
    interestSavedCents: 25_700,
  },
  LATE,
]

/** Answers the paycheck plan with those cards, so nothing is stored. */
export async function fakeCardShares(page: Page): Promise<void> {
  const split = { ...SPLIT, cardPlan: 'statement' as const }
  await page.route('**/api/actions/get_payday_playbook', (route) =>
    route.fulfill({ json: { result: { ...playbookOf({ split }), cards: CARDS } } }),
  )
}

/** Waits for the card, so the layout is never checked before it shows. */
export async function seeCardShares(page: Page): Promise<void> {
  const card = page.getByRole('region', { name: 'Why this much to each card' })
  await expect(card).toContainText('Left for cards')
}
