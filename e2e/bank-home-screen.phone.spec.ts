// Reconnecting a bank from the app added to an iPhone's Home Screen, the whole
// round trip: Plaid's hosted page opens in a window of its own, the owner signs
// in there, comes back, and the app saves the reconnect by itself. Also when
// iOS closed the app meanwhile, and when the owner gave up.
//
// The browser plays an iPhone's Home Screen app (an iPhone's user agent and a
// standalone display). Plaid is stood in for at the network (plaid.ts), and
// its hosted page is a plain page on an address no test can reach for real.

import { expect, test, type Page } from '@playwright/test'
import { IPHONE } from './phone'
import { standInForPlaid } from './plaid'

const HOSTED_URL = 'https://hosted.plaid.example/link/e2e'
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

/** The bank whose login broke, as standInForPlaid lists it. */
const BROKEN_BANK = '00000000-0000-4000-8000-0000000000b2'

test.use({ ...IPHONE, userAgent: IPHONE_SAFARI })

/** Opened from the Home Screen: iOS reports a standalone display. */
async function asHomeScreenApp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { get: () => true })
    const matchMedia = window.matchMedia.bind(window)
    window.matchMedia = (query: string) =>
      query.includes('display-mode: standalone')
        ? ({ ...matchMedia(query), matches: true, media: query } as MediaQueryList)
        : matchMedia(query)
  })
}

/**
 * Plaid's hosted page and the server's answers about it. Plaid says the
 * sign-in is still going until `sign` finishes it, linked or closed.
 */
async function standInForHostedPage(page: Page) {
  let outcome: 'waiting' | 'linked' | 'exited' = 'waiting'
  const asked: unknown[] = []
  const reconnected: unknown[] = []
  await standInForPlaid(page)
  await page.route('**/api/actions/create_link_token', (route) =>
    route.fulfill({ json: { result: { linkToken: 'hosted-e2e', hostedLinkUrl: HOSTED_URL } } }),
  )
  await page
    .context()
    .route(`${HOSTED_URL}**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Sign in to your bank</h1>' }),
    )
  await page.route('**/api/actions/hosted_bank_login', (route) => {
    asked.push(route.request().postDataJSON())
    const link = {
      publicToken: 'public-e2e',
      institution: { id: 'ins_14', name: 'Bank of Oklahoma' },
      accounts: [{ name: 'Checking', mask: '1234' }],
    }
    const result = outcome === 'linked' ? { status: 'linked', link } : { status: outcome }
    return route.fulfill({ json: { result } })
  })
  await page.route('**/api/actions/bank_reconnected', (route) => {
    reconnected.push(route.request().postDataJSON())
    return route.fulfill({
      json: {
        result: { connectionId: BROKEN_BANK, added: 0, modified: 0, removed: 0, error: null },
      },
    })
  })
  return {
    asked,
    reconnected,
    sign: (next: 'linked' | 'exited') => {
      outcome = next
    },
  }
}

/** Taps Fix login, then the link to Plaid's page, which opens in a window of its own. */
async function openBankSignIn(page: Page): Promise<Page> {
  await page.goto('/settings/banks')
  await page.getByRole('button', { name: 'Fix login' }).click()
  const opening = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Open bank sign-in' }).click()
  const hosted = await opening
  await expect(hosted.getByRole('heading', { name: 'Sign in to your bank' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Finish signing in' })).toBeVisible()
  return hosted
}

/** The owner switching back to the app, as iOS reports it. */
const backInTheApp = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

test.describe("reconnecting a bank on an iPhone's Home Screen app", () => {
  test.beforeEach(({ page }) => asHomeScreenApp(page))

  test('saves the reconnect by itself once the owner comes back', async ({ page }) => {
    const plaid = await standInForHostedPage(page)
    const hosted = await openBankSignIn(page)

    plaid.sign('linked')
    await hosted.close()
    await backInTheApp(page)

    await expect(page.getByRole('region', { name: 'Finish signing in' })).toBeHidden()
    expect(plaid.reconnected).toEqual([{ connectionId: BROKEN_BANK }])
    expect(plaid.asked.at(-1)).toEqual({ linkToken: 'hosted-e2e' })
    await expect(page.getByRole('button', { name: 'Fix login' })).toBeEnabled()
  })

  test('notices on its own, without being told the app is back', async ({ page }) => {
    const plaid = await standInForHostedPage(page)
    const hosted = await openBankSignIn(page)
    plaid.sign('linked')
    await hosted.close()
    // No event at all: the app asks every few seconds while on screen.
    await expect(page.getByRole('region', { name: 'Finish signing in' })).toBeHidden({
      timeout: 10_000,
    })
    expect(plaid.reconnected).toEqual([{ connectionId: BROKEN_BANK }])
  })

  test('picks the sign-in up when iOS closed the app meanwhile', async ({ page }) => {
    const plaid = await standInForHostedPage(page)
    const hosted = await openBankSignIn(page)
    plaid.sign('linked')
    await hosted.close()

    // iOS starts the app afresh, on its home screen.
    await page.goto('/')
    await expect(page).toHaveURL(/\/plaid\/return\?hosted$/)
    await expect(page.getByRole('heading', { name: 'Your bank is reconnected' })).toBeVisible()
    expect(plaid.reconnected).toEqual([{ connectionId: BROKEN_BANK }])

    // Once saved, a later start goes nowhere.
    await page.goto('/')
    await expect(page).not.toHaveURL(/plaid\/return/)
  })

  test('saves nothing and frees the button when the owner gave up', async ({ page }) => {
    const plaid = await standInForHostedPage(page)
    const hosted = await openBankSignIn(page)
    plaid.sign('exited')
    await hosted.close()
    await backInTheApp(page)

    await expect(page.getByRole('region', { name: 'Finish signing in' })).toBeHidden()
    await expect(page.getByRole('button', { name: 'Fix login' })).toBeEnabled()
    expect(plaid.reconnected).toEqual([])
  })

  test("still opens Plaid's own window in a browser tab", async ({ context }) => {
    // The same phone, but Leeway opened in Safari rather than from the Home Screen.
    const tab = await context.newPage()
    await standInForPlaid(tab)
    let hostedAsked = false
    await tab.route('**/api/actions/create_link_token', (route) => {
      hostedAsked = Boolean(route.request().postDataJSON()?.hosted)
      return route.fulfill({ json: { result: { linkToken: 'link-e2e', hostedLinkUrl: null } } })
    })
    await tab.goto('/settings/banks')
    await tab.getByRole('button', { name: 'Fix login' }).click()
    await expect(tab.getByRole('link', { name: 'Open bank sign-in' })).toHaveCount(0)
    expect(hostedAsked).toBe(false)
  })
})
