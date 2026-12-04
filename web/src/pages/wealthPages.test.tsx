// Wealth's sections that this tab added: How much you save and Things you
// own and owe, each under its own heading with Wealth's sections beside it,
// and Compare accounts, a tap deeper from Home's accounts, with a way back
// to Home. What each card holds is tested beside the card. Also the
// debts page's empty states, which offer the next step, and adding a loan
// no bank sends from Debts.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paths, SCREEN_ROUTES } from '../routes'
import { card, everyAccount, server as accountsServer } from '../test/accounts'
import { failing, renderSignedIn } from '../test/fake'
import { month, totalsOf } from '../test/months'
import { planServer, renderPlanning } from '../test/planning'
import { CompareAccountsPage } from './CompareAccounts'

afterEach(() => vi.unstubAllGlobals())

/** A usual month of saving a tenth of pay, and the money in and out behind it. */
const saving = {
  get_savings_rates: () => ({
    months: ['2026-09-01', '2026-10-01'].map((start) => ({
      start,
      current: false,
      percent: 10,
      savedCents: 40000,
      payCents: 400000,
    })),
    targetPercent: null,
    note: 'Counts transfers your bank shows.',
    payEstimated: false,
  }),
  get_monthly_totals: () =>
    totalsOf([month('2026-09-01', 400000, 300000), month('2026-10-01', 400000, 320000)]),
}

/** The way back above a page's title (not the tab of the same name), and that it lands there. */
async function goesBack(to: string, path: string) {
  const back = screen
    .getAllByRole('link', { name: to })
    .find((link) => link.classList.contains('back-link'))!
  expect(back).toHaveAttribute('href', path)
  await userEvent.click(back)
  expect(await screen.findByRole('heading', { level: 1, name: to })).toBeInTheDocument()
}

/** Wealth's sections beside the page, this one lit, and the overview a tap away. */
function inWealthSections(label: string) {
  const sections = within(screen.getByRole('navigation', { name: 'Wealth sections' }))
  expect(sections.getByRole('link', { current: 'page' })).toHaveTextContent(label)
  expect(sections.getByRole('link', { name: /Overview/ })).toHaveAttribute('href', '/wealth')
}

describe('How much you save', () => {
  it('leads with the savings rate, then money in and out by month', async () => {
    planServer({ ...saving, list_accounts: () => [], get_net_worth: () => ({ history: [] }) })
    renderPlanning(paths.savings())
    expect(screen.getByRole('heading', { level: 1, name: 'How much you save' })).toBeVisible()
    // The card is drawn anew once the rates arrive, so it is found again after.
    const rateCard = () => screen.getByRole('region', { name: 'Savings rate' })
    await waitFor(() => expect(rateCard()).toHaveTextContent('10%of pay, in a usual month'))
    const rate = rateCard()
    const flows = await screen.findByRole('region', { name: 'Money in and out' })
    expect(rate.compareDocumentPosition(flows)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    // Never a verdict on the rate: it leaves out some money taken from pay.
    expect(rate).not.toHaveTextContent(/low|too little|not enough/i)
    inWealthSections('Saving')
  })
})

describe('Things you own and owe', () => {
  it('holds what is entered by hand, under its own heading', async () => {
    planServer({ list_accounts: () => [], get_net_worth: () => ({ history: [] }) })
    renderPlanning(paths.owned())
    expect(screen.getByRole('heading', { level: 1, name: 'Things you own and owe' })).toBeVisible()
    const card = await screen.findByRole('region', { name: 'Entered by you' })
    expect(within(card).getByRole('button', { name: 'Add' })).toBeInTheDocument()
    inWealthSections('Own and owe')
  })
})

describe('Compare accounts', () => {
  it('offers every account to tick, under its own heading, with the way back to Home', async () => {
    accountsServer()
    renderSignedIn(
      <Routes>
        <Route path={SCREEN_ROUTES.compareAccounts} element={<CompareAccountsPage />} />
        <Route path={SCREEN_ROUTES.home} element={<h1>Home</h1>} />
      </Routes>,
      { route: paths.compareAccounts() },
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Compare accounts' })).toBeVisible()
    expect(await screen.findAllByRole('checkbox')).toHaveLength(everyAccount.length)
    await goesBack('Home', '/')
  })
})

describe('Debts with nothing to pay off', () => {
  it('says so plainly when no card or loan has a balance', async () => {
    planServer({ list_accounts: () => [{ ...card, balanceCents: 0 }] })
    renderPlanning(paths.debts())
    expect(await screen.findByRole('region', { name: 'Debts' })).toHaveTextContent(
      'No credit cards or loans with a balance, so nothing to pay off.',
    )
  })

  it('offers to connect a bank when there are no accounts yet', async () => {
    planServer({ list_accounts: () => [] })
    renderPlanning(paths.debts())
    const empty = await screen.findByRole('region', { name: 'Debts' })
    expect(within(empty).getByRole('link', { name: 'Connect a bank' })).toHaveAttribute(
      'href',
      '/settings/banks',
    )
  })
})

describe('Adding a loan from Debts', () => {
  const debtsServer = (accounts: unknown[]) =>
    planServer({
      list_accounts: () => accounts,
      list_owned_and_owed: () => ({ owned: [], owed: [], ownedCents: 0, owedCents: 0 }),
      add_owned_or_owed: (input) => ({ id: 'loan-family', ...input }),
      plan_debt_payoff: () => ({ debts: [], needsDetails: [], chosen: 'avalanche' }),
    })

  it('opens the form on Loan beside your debts, saves it, and closes', async () => {
    const server = debtsServer([card])
    renderPlanning(paths.debts())
    const user = userEvent.setup()
    const debts = await screen.findByRole('region', { name: 'Your debts' })
    await user.click(within(debts).getByRole('button', { name: 'Add a loan' }))
    const form = within(screen.getByRole('region', { name: 'Add a loan' }))
    expect(form.getByRole('button', { name: 'Loan' })).toHaveAttribute('aria-pressed', 'true')
    await user.type(form.getByRole('textbox', { name: 'Name' }), 'Loan from family')
    await user.type(form.getByRole('textbox', { name: 'Still owed' }), '3000')
    await user.click(form.getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(server.actions('add_owned_or_owed')).toEqual([
        {
          kind: 'loan',
          name: 'Loan from family',
          amountCents: 300_000,
          aprPercent: null,
          monthlyPaymentCents: null,
        },
      ]),
    )
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Add a loan' })).toBeNull())
  })

  it('offers it with nothing owed yet, and with no accounts at all', async () => {
    debtsServer([])
    renderPlanning(paths.debts())
    const user = userEvent.setup()
    const empty = await screen.findByRole('region', { name: 'Debts' })
    expect(empty).toHaveTextContent('Owe someone your bank does not show?')
    await user.click(within(empty).getByRole('button', { name: 'Add a loan' }))
    const form = within(await screen.findByRole('region', { name: 'Add a loan' }))
    await user.click(form.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('region', { name: 'Add a loan' })).toBeNull()
  })

  it('says why the form could not open', async () => {
    planServer({ list_accounts: () => [] }, { '/api/actions/list_owned_and_owed': failing('Down') })
    renderPlanning(paths.debts())
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a loan' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Down')
  })
})
