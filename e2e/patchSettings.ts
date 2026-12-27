// Stands in for parts of the settings as one page sees them, leaving the
// install's own saved settings alone (patchAnswer.ts).

import type { Page } from '@playwright/test'
import { patchAnswer, patchSession } from './patchAnswer'

type Settings = Record<string, unknown>

/** Applies this change to the settings this page reads, and to what a save answers with. */
export async function patchSettings(
  page: Page,
  change: (settings: Settings) => Settings,
): Promise<void> {
  await patchSession(page, (session) => ({ ...session, settings: change(session.settings) }))
  // Saving any setting answers with them all, so that answer is changed too.
  for (const action of ['get_settings', 'update_settings']) {
    await patchAnswer(page, `/api/actions/${action}`, (body) => ({
      ...body,
      result: change(body.result as Settings),
    }))
  }
}
