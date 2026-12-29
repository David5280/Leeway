// Stand-ins for Debts in the new look with a paycheck plan behind it: the
// seeded owner has no pay, so without them the page shows only what is owed.
// A costly card with years to go, its yearly fee, and investments the debt
// beats, all with amounts as long as they come.

import { expect, type Page } from '@playwright/test'
import { CARDS, lookAhead, type AheadFacts } from '../server/src/domain/horizon/ahead'
import { sellToPay } from '../server/src/domain/horizon/sellToPay'
import type { PaymentPlans } from '../server/src/domain/paymentPlans/view'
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
  ...{
    payoffOrder: 'rate',
    minimumsOnly: false,
    monthlyCents: 345_600,
    costs: [
      {
        name: 'Extraordinary Rewards Preferred Annual Membership Fee',
        amountCents: 98_765,
        inMonths: 2,
      },
    ],
    endings: [],
    goals: [],
  },
}
const CHOICE = { order: [CARDS], toCardsCents: 0, toGoalsCents: 0 }
const AHEAD = { facts: FACTS, choice: CHOICE, plan: lookAhead(FACTS, CHOICE), usual: null }

const INVESTED = {
  ...{ investedCents: 4_567_800, gainCents: -1_234_500, returnPercent: 6 },
  lossCountsBy: '2026-12-31',
  paid: sellToPay(AHEAD, 4_567_800, 6),
}

const PURCHASE = {
  ...{ transactionId: 'standIn', accountId: 'standIn', date: '2026-11-28' },
  ...{ name: 'Extraordinary Restaurants And Furniture', amountCents: 9_876_500 },
  cardName: 'Extraordinary Rewards Preferred Reserve Card',
}

/** A payment plan part way through, one to ask about, and a purchase to mark. */
const PLANS: PaymentPlans = {
  plans: [
    {
      ...{ id: 'plan', accountId: 'standIn', name: PURCHASE.name, cardName: PURCHASE.cardName },
      ...{ amountCents: 9_876_500, months: 60, startedOn: '2026-11-28', monthlyCents: 164_609 },
      ...{ paymentsLeft: 48, laterCents: 7_901_232, lastDueOn: '2030-12-28' },
    },
  ],
  asking: { ...PURCHASE, months: 24 },
  // A second, so the rows are checked against each other too.
  purchases: [PURCHASE, { ...PURCHASE, transactionId: 'second' }],
}

/** A payment plan, the question about another purchase, and two to mark. */
export async function fakePaymentPlans(page: Page): Promise<void> {
  await page.route('**/api/actions/list_payment_plans', (route) =>
    route.fulfill({ json: { result: PLANS } }),
  )
}

/** Answers every read with the longest it holds, so nothing is stored. */
export async function fakeDebtsInFull(page: Page): Promise<void> {
  await fakeCardDirection(page)
  await patchAnswer(page, '/api/actions/get_horizon', (answer) => ({
    ...answer,
    result: { ...(answer.result as object), ahead: AHEAD },
  }))
  await fakePaymentPlans(page)
  await page.route('**/api/actions/get_invested_beside_debt', (route) =>
    route.fulfill({ json: { result: INVESTED } }),
  )
}

/** Opens the boxes that mark a purchase, so they are laid out with the plan and the question. */
export async function seePaymentPlans(page: Page): Promise<void> {
  const plans = page.getByRole('region', { name: '0% payment plans' })
  await plans.getByRole('button', { name: 'Mark a purchase as on one' }).click()
  await expect(plans.getByRole('button', { name: 'Mark it' })).toBeVisible()
}

/** Waits for the parts that come last, so the layout is never checked before they show. */
export async function seeDebtsInFull(page: Page): Promise<void> {
  await expect(page.getByRole('region', { name: /worth its fee/ })).toContainText('The next fee')
  await seePaymentPlans(page)
  await expect(page.getByRole('region', { name: 'What a lower rate would save' })).toBeVisible()
  const invested = page.getByRole('region', { name: 'Your investments beside your debt' })
  await expect(invested).toContainText('Left invested')
}
