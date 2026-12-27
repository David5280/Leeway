// Changes what one page is answered, leaving the server and what it keeps
// alone, so no later test finds it changed. Every change to one address goes
// through one route, since a second route that fetched for itself would skip
// the first: a theme and a layout, or a bank and a public address, both apply.

import type { Page } from '@playwright/test'

type Body = Record<string, unknown>
type Change = (body: Body) => Body

const changes = new WeakMap<Page, Map<string, Change[]>>()

/** Applies this change to every good answer the page gets from this address. */
export async function patchAnswer(page: Page, path: string, change: Change): Promise<void> {
  const known = changes.get(page) ?? new Map<string, Change[]>()
  changes.set(page, known)
  const list = known.get(path)
  if (list) {
    list.push(change)
    return
  }
  const applied = [change]
  known.set(path, applied)
  await page.route(`**${path}`, async (route) => {
    try {
      const response = await route.fetch()
      if (!response.ok()) return await route.fulfill({ response })
      const body = (await response.json()) as Body
      await route.fulfill({ response, json: applied.reduce((now, one) => one(now), body) })
    } catch (error) {
      // A read still on its way as the test ends has no page left to answer:
      // its response is disposed with the page.
      if (page.isClosed() || /disposed|closed/i.test(String(error))) return
      throw error
    }
  })
}

/** Whose session the first answer carries, and their settings; null when signed out. */
type Session = { owner: Body; settings: Body } | null

/** Applies this change to the session in the app's first answer (server/src/http/status.ts). */
export const patchSession = (page: Page, change: (session: NonNullable<Session>) => Session) =>
  patchAnswer(page, '/api/status', (status) => {
    const session = status.session as Session
    return { ...status, session: session && change(session) }
  })
