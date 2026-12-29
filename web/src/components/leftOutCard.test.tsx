// "Not counted yet" where it is met: under net worth in both looks, and on
// Paying off your debts. The sentence itself is in leftOutWords.test.ts.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LoanLeftOut } from '../../../server/src/domain/billFinancing'
import { paths } from '../routes'
import { failing } from '../test/fake'
import { NOTHING, serveOwned } from '../test/owned'
import { debtPlans, renderPlanning } from '../test/planning'

afterEach(() => vi.unstubAllGlobals())

const BOAT = { billId: 'boat', name: 'Boat loan', monthlyCents: 21_000, isLoan: true }
const CAR = { billId: 'car', name: 'Acme Motor Finance', monthlyCents: 32_000, isLoan: false }

const worthWith = (leftOut: LoanLeftOut[]) => ({
  ...{ assetsCents: 500_000, liabilitiesCents: 0, netWorthCents: 500_000 },
  ...{ history: [], historyStart: null, estimatedBefore: null, leftOut },
})

const card = () => screen.findByRole('region', { name: 'Not counted yet' })
const gone = () =>
  waitFor(() => expect(screen.queryByRole('region', { name: 'Not counted yet' })).toBeNull())

describe('loans not counted yet', () => {
  it('are said under net worth, and added from the bill that pays them', async () => {
    let leftOut: LoanLeftOut[] = [BOAT]
    const server = serveOwned(
      NOTHING,
      {},
      {
        get_net_worth: () => worthWith(leftOut),
        add_owned_or_owed: (input) => {
          leftOut = []
          return input
        },
      },
    )
    renderPlanning(paths.wealth())
    expect(await card()).toHaveTextContent('Boat loan $210 a month')
    expect(screen.getByRole('button', { name: /^Net worth/ })).toHaveTextContent(
      'This leaves out what’s left on Boat loan.',
    )
    const user = userEvent.setup()
    await user.click(within(await card()).getByRole('button', { name: 'Add what’s left' }))
    const form = within(await screen.findByRole('region', { name: 'Add a loan' }))
    // The bill's own name and payment, so Leeway knows the two are one loan.
    expect(form.getByRole('textbox', { name: 'Name' })).toHaveValue('Boat loan')
    expect(form.getByRole('textbox', { name: 'Monthly payment' })).toHaveValue('210')
    await user.type(form.getByRole('textbox', { name: 'Still owed' }), '6400')
    await user.click(form.getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(server.actions('add_owned_or_owed')).toMatchObject([
        { kind: 'loan', name: 'Boat loan', amountCents: 640_000, monthlyPaymentCents: 21_000 },
      ]),
    )
    await gone()
  })

  it('come back when adding one is called off', async () => {
    serveOwned(NOTHING, {}, { get_net_worth: () => worthWith([BOAT]) })
    renderPlanning(paths.wealth())
    const user = userEvent.setup()
    await user.click(within(await card()).getByRole('button', { name: 'Add what’s left' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(await card()).toBeVisible()
  })

  it('asks which one is a lease, which then has nothing left to count', async () => {
    let leftOut: LoanLeftOut[] = [CAR]
    const server = serveOwned(
      NOTHING,
      {},
      {
        get_net_worth: () => worthWith(leftOut),
        update_bill: (input) => {
          leftOut = []
          return input
        },
      },
    )
    renderPlanning(paths.wealth())
    const asked = within(await card()).getByRole('group', {
      name: 'What Acme Motor Finance pays off',
    })
    expect(asked).toHaveTextContent('Is it a loan or a lease?')
    expect(within(await card()).queryByRole('button', { name: 'Add what’s left' })).toBeNull()
    await userEvent.click(within(asked).getByRole('button', { name: 'Lease' }))
    await waitFor(() =>
      expect(server.actions('update_bill')).toEqual([{ id: 'car', financing: 'lease' }]),
    )
    await gone()
  })

  it('says why an answer could not be kept', async () => {
    serveOwned(
      NOTHING,
      { '/api/actions/update_bill': failing('Try again later.') },
      {
        get_net_worth: () => worthWith([CAR]),
      },
    )
    renderPlanning(paths.wealth())
    await userEvent.click(within(await card()).getByRole('button', { name: 'Loan' }))
    expect(await within(await card()).findByText('Try again later.')).toBeVisible()
  })

  it('shows beside the debts too', async () => {
    const plans = { ...debtPlans([]), leftOut: [BOAT] }
    serveOwned(NOTHING, {}, { plan_debt_payoff: () => plans })
    renderPlanning(paths.cardPayoff())
    expect(await card()).toHaveTextContent('Boat loan $210 a month')
  })
})
