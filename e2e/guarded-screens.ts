// The screens the phone layout guard (layout-guard.phone.spec.ts) checks:
// every route the app answers (web/src/routes.ts), with long names seeded,
// and the forms people open on them.

import { expect, type Page } from '@playwright/test'
import * as ai from './ai'
import { ALERT_SCREENS } from './alert-screens'
import { BANK_SCREENS } from './bank-screens'
import { pretendCalendar } from './calendar'
import { CALENDAR_SCREENS } from './calendar-screens'
import { CHAT_SCREENS } from './chat-screens'
import { CONNECT_SCREEN } from './connect-screen'
import { fakeCardDirection, seeCardDirection } from './cardDirection'
import { fakeCardShares, seeCardShares } from './cardShares'
import { fakeDebtsInFull, seeDebtsInFull } from './debtsInFull'
import { fakeIdleCash } from './idleCash'
import { mockReader } from './paystub'
import { PAYSTUB_SCREENS } from './paystub-screens'
import { at, open, type Screen } from './screen'
import { SEEDED_ACCOUNTS, type Seeded } from './seed'
import { SETTINGS_GROUPS } from './settings-groups'
import { fakeShopAround, seeShopAround } from './shopAround'
import { fakePastLimit, seePastLimit } from './spendingLimit'
import { TRANSACTION_SCREENS } from './transaction-screens'
import { revealWidgetToken } from './widget'
import { fakeWorthMoves, seeWorthMoves } from './worthMoves'

/** The retirement projection of an owner born in 1986, worked out by the server and not kept. */
async function withBirthYear(page: Page) {
  await page.route('**/api/actions/project_retirement', (route) =>
    route.continue({ postData: JSON.stringify({ birthYear: 1986 }) }),
  )
}

/** Every account as the server lists it, with no APR, as a card is before one is added. */
async function withoutAprs(page: Page) {
  await page.route('**/api/actions/list_accounts', async (route) => {
    const response = await route.fetch()
    const { result } = (await response.json()) as { result: { aprPercent: number | null }[] }
    await route.fulfill({
      response,
      json: { result: result.map((account) => ({ ...account, aprPercent: null })) },
    })
  })
}

/** A key that looks like a new one, answered without making it, so no key is left behind. */
async function revealKey(page: Page) {
  await page.route('**/api/actions/create_token', (route) =>
    route.fulfill({
      json: {
        result: {
          id: '00000000-0000-4000-8000-000000000000',
          name: 'Claude on the laptop upstairs',
          scope: 'read',
          createdAt: new Date().toISOString(),
          lastUsedAt: null,
          token: `lw_${'x'.repeat(43)}`,
        },
      },
    }),
  )
  await page.getByRole('button', { name: 'Create a key' }).click()
  await expect(page.getByLabel('New key')).toBeVisible()
}

/**
 * Asks Plan's afford check about a long-named thing at a price no seeded
 * account covers, so the longest answer shows: the reasons, when saving gets
 * there, and Save for it.
 */
async function checkPurchase(page: Page) {
  const form = page.getByRole('form', { name: 'Can I afford it?' })
  await form
    .getByRole('textbox', { name: 'What is it?' })
    .fill('A very long weekend away in the mountains')
  await form.getByRole('textbox', { name: 'Price' }).fill('1000000')
  await form.getByRole('button', { name: 'Check' }).click()
  const answer = page.getByRole('status', { name: 'The answer' })
  await expect(answer.getByRole('button', { name: 'Save for it' })).toBeVisible()
}

/** The first seeded category's page. */
const categoryPage = (seeded: Seeded) => `/spending/${seeded.categories[0]}`

/** Every screen the app's router answers, and the forms that open on them. */
export const SCREENS: Screen[] = [
  at('home', '/'),
  at('home', '/', {
    name: '/ while editing its layout in place',
    inNewLook: false,
    on: (phone) => phone.editsInPlace,
    then: open('Edit layout', (page) => page.getByRole('button', { name: 'Done' })),
  }),
  at('home', '/', {
    name: "/ with every widget, and Leeway's summary as the AI model is gone",
    inNewLook: false,
    // Only Anthropic can retire a model: the summary's answer is stood in for (ai.ts).
    before: ai.pretendSummaryModelGone,
    then: ai.seeSummaryModelGone,
  }),
  // The new look as it is tried, at the same addresses with /horizon in front.
  // Its pages past the tabs run in it as the owner's own look (layout-guard.phone.spec.ts).
  at('home', '/horizon'),
  at('home', '/horizon', {
    name: '/horizon with a splurge typed in and its price shown',
    then: async (page) => {
      await page.getByRole('textbox', { name: 'Want to buy something?' }).fill('1000000')
      await expect(page.getByRole('button', { name: 'Back to the plan' })).toBeVisible()
    },
  }),
  at('home', '/horizon', {
    name: '/horizon arranging the blocks under the picture',
    then: async (page) => {
      await page.getByRole('button', { name: 'Arrange these' }).click()
      await expect(page.getByRole('button', { name: 'Done' })).toBeVisible()
    },
  }),
  at('spending', '/horizon/spending'),
  at('spending', '/horizon/spending', {
    name: '/horizon/spending with a category opened',
    then: async (page) => {
      const category = page.getByRole('region', { name: /^Where it went/ }).getByRole('button')
      await category.first().click()
      await expect(page.getByRole('link', { name: /^Everything about/ })).toBeVisible()
    },
  }),
  at('plan', '/horizon/plan'),
  at('cardPayoff', '/horizon/plan/cards', {
    name: '/horizon/plan/cards with a plan to be debt free',
    before: fakeDebtsInFull,
    then: seeDebtsInFull,
  }),
  at('bills', '/horizon/spending/bills', {
    name: '/horizon/spending/bills with costs worth a quote',
    before: fakeShopAround,
    then: seeShopAround,
  }),
  at('wealth', '/horizon/wealth'),
  at('wealth', '/horizon/wealth', {
    name: '/horizon/wealth with what moved net worth',
    before: fakeWorthMoves,
    then: seeWorthMoves,
  }),
  at('wealth', '/horizon/wealth', {
    name: '/horizon/wealth stopping work a year sooner',
    before: withBirthYear,
    then: async (page) => {
      await page.getByRole('slider', { name: 'The age you stop working' }).press('ArrowLeft')
      await expect(page.getByRole('button', { name: /^Plan to stop at/ })).toBeVisible()
    },
  }),
  // Each account's own page, a tap deeper from Home, named for its kind.
  ...SEEDED_ACCOUNTS.map((kind, index) => ({
    ...at('account', `the ${kind} account page`),
    path: (seeded: Seeded) => `/accounts/${seeded.accounts[index]}`,
  })),
  {
    name: "the credit card account page asking for the card's APR",
    route: 'account',
    path: (seeded: Seeded) =>
      `/accounts/${seeded.accounts[SEEDED_ACCOUNTS.indexOf('credit card')]}`,
    // The seeded card has an APR; the prompt shows in its place without one.
    before: withoutAprs,
  },
  at('compareAccounts', '/accounts/compare'),
  at('wealth', '/wealth'),
  at('inbox', '/inbox'),
  ...TRANSACTION_SCREENS,
  at('importTransactions', '/spending/activity/import'),
  at('importTransactions', '/spending/activity/import', {
    name: '/spending/activity/import with a file chosen',
    then: async (page) => {
      await page.getByLabel('Choose a CSV file').setInputFiles('e2e/fixtures/old-checking.csv')
      await expect(page.getByText('old-checking.csv')).toBeVisible()
    },
  }),
  at('spending', '/spending'),
  at('spending', '/spending', {
    name: '/spending adding a category',
    then: open('New category', (page) => page.getByRole('region', { name: 'New category' })),
  }),
  at('spending', '/spending', {
    name: '/spending past the paycheck plan',
    inNewLook: false,
    // Only a kept paycheck has a plan, so the answer is stood in for.
    before: fakePastLimit,
    then: seePastLimit,
  }),
  at('spending', '/spending?period=-1', { name: '/spending on the last period' }),
  at('year', '/spending/year'),
  at('activity', '/spending/activity?period=-1', {
    name: '/spending/activity on the last period',
  }),
  { name: 'a category page', route: 'category', path: categoryPage },
  {
    name: 'a category page making a rule',
    route: 'category',
    path: categoryPage,
    then: open(/New rule/, (page) => page.getByRole('form', { name: 'New rule' })),
  },
  ...CHAT_SCREENS,
  at('plan', '/plan'),
  at('plan', '/plan', {
    name: '/plan changing the pay',
    then: open('Not quite', (page) => page.getByRole('form', { name: 'Enter your pay' })),
  }),
  at('plan', '/plan', {
    name: '/plan with why each card gets its amount',
    inNewLook: false,
    // Only a linked bank has statements to pay, so the plan is stood in for.
    before: fakeCardShares,
    then: seeCardShares,
  }),
  at('cardPayoff', '/plan/cards'),
  at('cardPayoff', '/plan/cards', {
    name: '/plan/cards with cards going up',
    // Only a linked bank has card history to read, so the answer is stood in for.
    before: fakeCardDirection,
    then: seeCardDirection,
  }),
  at('plan', '/plan', {
    // The new paycheck's card always shows, with or without a pay schedule.
    name: '/plan what this paycheck covers',
    inNewLook: false,
    then: open(/This paycheck/, (page) => page.getByRole('dialog', { name: 'This paycheck' })),
  }),
  at('bills', '/spending/bills'),
  at('bills', '/spending/bills', {
    name: '/spending/bills adding a bill',
    then: open('Add a bill', (page) => page.getByRole('region', { name: 'New bill' })),
  }),
  at('plan', '/plan', {
    name: '/plan adding a goal',
    then: open('Add a goal', (page) => page.getByRole('region', { name: 'New goal' })),
  }),
  at('plan', '/plan', {
    name: '/plan with the answer to can I afford it',
    then: checkPurchase,
  }),
  at('plan', '/plan', {
    name: '/plan adding a yearly cost',
    then: open('Add a yearly cost', (page) => page.getByRole('form', { name: 'New yearly cost' })),
  }),
  at('retirement', '/wealth/retirement'),
  at('retirement', '/wealth/retirement', {
    name: '/wealth/retirement adding a pension',
    then: async (page) => {
      await open('Add a pension', (page) => page.getByRole('form', { name: 'New pension' }))(page)
      // Unfold the plan's figures, so they are checked too.
      await page.getByText('More details (optional)').click()
    },
  }),
  at('retirement', '/wealth/retirement', {
    name: "/wealth/retirement changing a pension's figures",
    then: open('Edit figures', (page) => page.getByRole('form', { name: 'Pension figures' })),
  }),
  ...PAYSTUB_SCREENS,
  at('wealth', '/wealth', {
    name: '/wealth with cash that could earn more',
    // The shared install holds an overdrawn account, which hides the card, so
    // the answer is stood in for (idle-cash.spec.ts reads the server's own).
    before: fakeIdleCash,
  }),
  at('wealth', '/wealth', {
    name: '/wealth adding something owned or owed',
    then: open(/^Add$/, (page) => page.getByRole('form', { name: 'Add something' })),
  }),
  at('wealth', '/wealth', {
    name: '/wealth changing a loan entered by hand',
    then: open(/^Car loan/, (page) => page.getByRole('form', { name: 'Edit Car loan' })),
  }),
  ...CALENDAR_SCREENS,
  ...SETTINGS_GROUPS.map((group) => at('settings', `/settings/${group}`)),
  // With no Anthropic key the plain visit shows the key note; these stand in for the reader.
  at('settings', '/settings/paystub', {
    name: '/settings/paystub able to read a paystub',
    before: async (page) => {
      await mockReader(page)
    },
    then: (page) => expect(page.getByRole('button', { name: 'Import a paystub' })).toBeVisible(),
  }),
  at('settings', '/settings/paystub', {
    name: '/settings/paystub choosing a file',
    before: async (page) => {
      await mockReader(page)
    },
    then: open('Import a paystub', (page) => page.getByText(/reads every line on it/)),
  }),
  at('settings', '/settings/accounts', {
    name: '/settings/accounts adding an account by hand',
    then: open('Add an account by hand', (page) => page.getByRole('form', { name: 'New account' })),
  }),
  at('settings', '/settings/assistant', {
    name: '/settings/assistant showing a new key',
    then: revealKey,
  }),
  at('settings', '/settings/ai', {
    name: '/settings/ai with a key set and a month near its limit',
    // No model is called in the tests: the month's spending is stood in for (ai.ts).
    before: ai.pretendBusyMonth,
    then: (page) => expect(page.getByText(/AI has spent \$4\.10/).first()).toBeVisible(),
  }),
  at('settings', '/settings/ai', {
    name: '/settings/ai with one model gone and unpriced, and one retiring',
    // Only Anthropic can retire a model: its answer is stood in for (ai.ts).
    before: ai.pretendModelTrouble,
    then: ai.seeModelTrouble,
  }),
  at('settings', '/settings/data', {
    name: '/settings/data with a tax year exported',
    then: async (page) => {
      await page.getByRole('button', { name: /^Download \d{4} CSV$/ }).click()
      await expect(page.getByText('Interest', { exact: true })).toBeVisible()
    },
  }),
  at('settings', '/settings/widget', {
    name: '/settings/widget showing a new token',
    then: revealWidgetToken,
  }),
  at('settings', '/settings/calendar', {
    name: '/settings/calendar linked, its last read failed, noting events left out',
    before: (page) => pretendCalendar(page),
  }),
  ...BANK_SCREENS,
  ...ALERT_SCREENS,
  at('connectProblem', '/connect'),
  // With no bank sign-in waiting, it says so: the state a stale or reopened link lands on.
  at('bankReturn', '/plaid/return?oauth_state_id=layout-guard'),
  CONNECT_SCREEN,
]
