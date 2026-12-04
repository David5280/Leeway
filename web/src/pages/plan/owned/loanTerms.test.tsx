// A loan's repayment plan in the form (LoanTerms.tsx), opened from Debts on
// 4 Dec 2026: the month a payment pays it off, and the payment an end month
// needs, which is what gets saved.

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paths } from '../../../routes'
import { card } from '../../../test/accounts'
import { planServer, renderPlanning } from '../../../test/planning'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-04T18:00:00Z'))
})
afterEach(() => vi.useRealTimers())

/** The Add a loan form, open, with what is still owed typed when `owed` is given. */
async function openLoanForm(owed?: string) {
  const server = planServer({
    list_accounts: () => [card],
    list_owned_and_owed: () => ({ owned: [], owed: [], ownedCents: 0, owedCents: 0 }),
    add_owned_or_owed: (input) => ({ id: 'loan-family', ...input }),
    plan_debt_payoff: () => ({ debts: [], needsDetails: [], chosen: 'avalanche' }),
  })
  renderPlanning(paths.debts())
  const user = userEvent.setup()
  const debts = await screen.findByRole('region', { name: 'Your debts' })
  await user.click(within(debts).getByRole('button', { name: 'Add a loan' }))
  const form = within(await screen.findByRole('region', { name: 'Add a loan' }))
  await user.type(form.getByRole('textbox', { name: 'Name' }), 'Loan from family')
  if (owed) await user.type(form.getByRole('textbox', { name: 'Still owed' }), owed)
  return { server, user, form }
}

describe('A loan paid back by a monthly payment', () => {
  it('says the month it is paid off', async () => {
    const { user, form } = await openLoanForm('3000')
    await user.type(form.getByRole('textbox', { name: 'Monthly payment' }), '500')
    expect(form.getByRole('status')).toHaveTextContent('Paid off Jun 2027, 6 payments.')
  })

  it('says when the payment never pays it off', async () => {
    const { user, form } = await openLoanForm('10000')
    await user.type(form.getByRole('textbox', { name: 'Rate, %' }), '24')
    await user.type(form.getByRole('textbox', { name: 'Monthly payment' }), '150')
    expect(form.getByRole('status')).toHaveTextContent('does not cover the interest')
  })
})

describe('A loan paid back by an end date', () => {
  it('works out the payment, and saves it as the monthly payment', async () => {
    const { server, user, form } = await openLoanForm('3000')
    await user.click(form.getByRole('button', { name: 'End date' }))
    fireEvent.change(form.getByLabelText('Paid off by'), { target: { value: '2027-06' } })
    expect(form.getByRole('status')).toHaveTextContent(
      '$500.00 a month, 6 payments. Saved as the monthly payment.',
    )
    // Back on the payment, it reads what the end date filled in, and the same month.
    await user.click(form.getByRole('button', { name: 'Monthly payment' }))
    expect(form.getByRole('textbox', { name: 'Monthly payment' })).toHaveValue('500')
    expect(form.getByRole('status')).toHaveTextContent('Paid off Jun 2027')
    await user.click(form.getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(server.actions('add_owned_or_owed')).toEqual([
        {
          kind: 'loan',
          name: 'Loan from family',
          amountCents: 300_000,
          aprPercent: null,
          monthlyPaymentCents: 50_000,
        },
      ]),
    )
  })

  it('asks for a month after this one, and for what is owed first', async () => {
    const { user, form } = await openLoanForm()
    await user.click(form.getByRole('button', { name: 'End date' }))
    const month = form.getByLabelText('Paid off by')
    fireEvent.change(month, { target: { value: '2027-06' } })
    expect(form.getByRole('status')).toHaveTextContent('Fill in what is still owed first.')
    fireEvent.change(month, { target: { value: '2026-12' } })
    expect(form.getByRole('status')).toHaveTextContent('Pick a month after this one.')
    // The payment box waits on the other choice.
    expect(form.queryByRole('textbox', { name: 'Monthly payment' })).toBeNull()
  })
})
