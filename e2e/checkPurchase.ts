// Plan's afford check, opened for the phone layout guard (guarded-screens.ts).

import { expect, type Page } from '@playwright/test'

/**
 * Asks Plan's afford check about a long-named thing at a price no seeded
 * account covers, so the longest answer shows: the reasons, when saving gets
 * there, and Save for it.
 */
export async function checkPurchase(page: Page) {
  const form = page.getByRole('form', { name: 'Can I afford it?' })
  await form
    .getByRole('textbox', { name: 'What is it?' })
    .fill('A very long weekend away in the mountains')
  await form.getByRole('textbox', { name: 'Price' }).fill('1000000')
  await form.getByRole('button', { name: 'Check' }).click()
  const answer = page.getByRole('status', { name: 'The answer' })
  await expect(answer.getByRole('button', { name: 'Save for it' })).toBeVisible()
}
