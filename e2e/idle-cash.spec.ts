// Cash that could earn more, a section of Wealth, from a seeded
// household in which the server itself finds some: its answer adds up, the
// card says it with the rate it assumes and agrees with cash until payday on
// Plan, and the math opens under the same name with the rounding as its own row.

import { expect, test } from '@playwright/test'
import type { IdleCash } from '../server/src/domain/idleCash'
import { emptyIdleCashSeed, removeIdleCash, seedIdleCash } from './idleCash'
import { action } from './seed'

const NAME = 'Cash that could earn more'

/** Whole dollars, as the app writes them. */
const dollars = (cents: number) => `$${(cents / 100).toLocaleString('en-US')}`

test.describe('cash that could earn more', () => {
  const seed = emptyIdleCashSeed()
  /** The payday the seeded pay sets, which every figure below counts to. */
  let nextPayday = ''

  test.beforeAll(async ({ request }) => {
    nextPayday = (await seedIdleCash(request, seed)).nextPayday
  })
  test.afterAll(async ({ request }) => {
    await removeIdleCash(request, seed)
  })

  test('the server finds it, with math that adds up and the rate it assumes', async ({
    request,
  }) => {
    const idle = await action<IdleCash>(request, 'get_idle_cash')
    expect(idle).toMatchObject({
      suggested: true,
      reason: null,
      checkingCents: 980_000,
      billsCents: 145_000,
      // $412.30 owed, rounded up as every need is.
      cardsOwedCents: 41_300,
      apyPercent: 4,
      // From the regular pay, not the install's own budget period.
      nextPayday,
    })
    // About $40 a day of everyday spending over the 9 days or so to payday and a
    // 14-day cushion keeps $2,800 or so back, leaving $7,000 and some dollars
    // to round off. The seeded spending lands on set days of each finished
    // month, so how many of them the usual month's window holds moves with the
    // date (as does a payday moved off a weekend or holiday): $30 to $45 a day,
    // which leaves $6,900 to $7,300. The math below is exact on any date.
    expect(idle.idleCents).toBeGreaterThanOrEqual(690_000)
    expect(idle.idleCents).toBeLessThanOrEqual(730_000)
    expect(idle.roundedOffCents).toBeGreaterThan(0)
    const kept =
      idle.billsCents +
      idle.spendingCents +
      idle.cardsOwedCents +
      idle.cushionCents +
      idle.roundedOffCents
    expect(idle.checkingCents - kept).toBe(idle.idleCents)
    expect(idle.idleCents % 10_000).toBe(0)
  })

  test('the card agrees with cash until payday, and opens its math', async ({ page, request }) => {
    const idle = await action<IdleCash>(request, 'get_idle_cash')
    await page.goto('/plan')
    const cash = page.getByRole('region', { name: 'Until payday' })
    await expect(cash).toContainText(`${dollars(idle.checkingCents)} in checking`)
    // The bills behind it are in the card's math.
    await cash.getByRole('button', { name: /Cash until payday/ }).click()
    await expect(page.getByRole('dialog', { name: 'Until payday' })).toContainText(
      dollars(idle.billsCents),
    )

    // It is on How much you save, one of Wealth's sections.
    await page.goto('/wealth')
    await page
      .getByRole('navigation', { name: 'Wealth sections' })
      .getByRole('link', { name: 'Saving' })
      .click()
    await expect(page).toHaveURL(/\/wealth\/savings$/)
    const card = page.getByRole('region', { name: NAME })
    await expect(card).toContainText(`${dollars(idle.idleCents)} in checking isn't needed`)
    await expect(card).toContainText('In savings at an assumed 4% APY')
    await card.getByRole('button').click()
    const drill = page.getByRole('dialog', { name: NAME })
    await expect(drill).toContainText('Could sit in savings')
    await expect(drill).toContainText('credit cards owed')
    await expect(drill).toContainText('Leeway never moves money')
    await expect(drill).toContainText('rounded down')
  })
})
