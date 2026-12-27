// Stand-ins for Debts in the new look with a paycheck plan behind it: the
// seeded owner has no pay, so without them the page shows only what is owed.
// A costly card with years to go, its yearly fee, and investments the debt
// beats, all with amounts as long as they come.

import { expect, type Page } from '@playwright/test'
import { CARDS, lookAhead, type AheadFacts } from '../server/src/domain/horizon/ahead'
import { sellToPay } from '../server/src/domain/horizon/sellToPay'
import { fakeCardDirection } from './cardDirection'
import { patchAnswer } from './patchAnswer'

const FACTS: AheadFacts = {
  debts: [
    {
      ...{ accountId: 'standIn', name: 'Extraordinary Rewards Preferred Reserve Card' },
      ...{ paydownCents: 0, statementCents: 9_876_500, aprBps: 2_899, interestCents: 0 },
      ...{ minimumCents: 123_400, minimumDueCents: 0, dueDate: '2026-12-28', startsCharging: true },
    },
  ],
  ...{ payoffOrder: 'rate', minimumsOnly: false, monthlyCents: 345_600, endings: [], goals: [] },
}
const CHOICE = { order: [CARDS], toCardsCents: 0, toGoalsCents: 0 }
const AHEAD = { facts: FACTS, choice: CHOICE, plan: lookAhead(FACTS, CHOICE), usual: null }

const INVESTED = {
  ...{ investedCents: 4_567_800, gainCents: 1_234_500, returnPercent: 6 },
  paid: sellToPay(AHEAD, 4_567_800, 6),
}

/** Answers every read with the longest it holds, so nothing is stored. */
export async function fakeDebtsInFull(page: Page): Promise<void> {
  await fakeCardDirection(page)
  await patchAnswer(page, '/api/actions/get_horizon', (answer) => ({
    ...answer,
    result: { ...(answer.result as object), ahead: AHEAD },
  }))
  await page.route('**/api/actions/get_invested_beside_debt', (route) =>
    route.fulfill({ json: { result: INVESTED } }),
  )
}

/** Waits for the parts that come last, so the layout is never checked before they show. */
export async function seeDebtsInFull(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: /worth its fee/ })).toContainText('The next fee')
  await expect(page.getByRole('region', { name: 'What a lower rate would save' })).toBeVisible()
  const invested = page.getByRole('region', { name: 'Your investments beside your debt' })
  await expect(invested).toContainText('Left invested')
}
