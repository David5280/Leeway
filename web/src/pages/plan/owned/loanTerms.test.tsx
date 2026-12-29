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
    plan_debt_payoff: () => ({ debts: [], needsDetails: [], chosen: 'avalanche', leftOut: [] }),
  })
  renderPlanning(paths.cardPayoff())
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
    await user.type(form.getByRole('textbox', { name: 'Monthly payment' }), '0')
    expect(form.getByRole('status')).toHaveTextContent('Paid off Jan 2027, 1 payment.')
  })

  it('says when the payment never pays it off', async () => {
    const { user, form } = await openLoanForm('10000')
    await user.type(form.getByRole('textbox', { name: 'Rate, %' }), '24')
    await user.type(form.getByRole('textbox', { name: 'Monthly payment' }), '150')
    expect(form.getByRole('status')).toHaveTextContent('does not cover the interest')
  })

  it('says when the payment would take more than 50 years', async () => {
    const { user, form } = await openLoanForm('3000')
    await user.type(form.getByRole('textbox', { name: 'Monthly payment' }), '0.01')
    expect(form.getByRole('status')).toHaveTextContent('more than 50 years')
  })

  it('works nothing out while the rate cannot be saved', async () => {
    const { user, form } = await openLoanForm('3000')
    await user.type(form.getByRole('textbox', { name: 'Monthly payment' }), '500')
    await user.type(form.getByRole('textbox', { name: 'Rate, %' }), 'six')
    expect(form.getByRole('status')).toBeEmptyDOMElement()
    await user.clear(form.getByRole('textbox', { name: 'Rate, %' }))
    await user.type(form.getByRole('textbox', { name: 'Rate, %' }), '150')
    expect(form.getByRole('status')).toBeEmptyDOMElement()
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

  it('keeps the payment right when what is owed changes after the month', async () => {
    const { server, user, form } = await openLoanForm('3000')
    await user.click(form.getByRole('button', { name: 'End date' }))
    fireEvent.change(form.getByLabelText('Paid off by'), { target: { value: '2027-06' } })
    const owed = form.getByRole('textbox', { name: 'Still owed' })
    await user.clear(owed)
    await user.type(owed, '6000')
    expect(form.getByRole('status')).toHaveTextContent('$1,000.00 a month, 6 payments.')
    await user.click(form.getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(server.actions('add_owned_or_owed')).toEqual([
        expect.objectContaining({ amountCents: 600_000, monthlyPaymentCents: 100_000 }),
      ]),
    )
  })

  it('fills the payment in once what is owed is typed after the month', async () => {
    const { user, form } = await openLoanForm()
    await user.click(form.getByRole('button', { name: 'End date' }))
    fireEvent.change(form.getByLabelText('Paid off by'), { target: { value: '2027-06' } })
    await user.type(form.getByRole('textbox', { name: 'Still owed' }), '3000')
    expect(form.getByRole('status')).toHaveTextContent('$500.00 a month, 6 payments.')
    // The month stays picked across a look at the payment.
    await user.click(form.getByRole('button', { name: 'Monthly payment' }))
    expect(form.getByRole('textbox', { name: 'Monthly payment' })).toHaveValue('500')
    await user.click(form.getByRole('button', { name: 'End date' }))
    expect(form.getByLabelText('Paid off by')).toHaveValue('2027-06')
  })

  it('reads a month typed by hand only once it is whole, and within 50 years', async () => {
    const { form } = await openLoanForm('3000')
    await userEvent.click(form.getByRole('button', { name: 'End date' }))
    const month = form.getByLabelText('Paid off by')
    expect(month).toHaveAttribute('min', '2027-01')
    expect(month).toHaveAttribute('max', '2076-12')
    // A browser with no month picker shows a text box, where a half typed month passes
    // through; jsdom would drop it from a month box, so the box becomes text as there.
    month.setAttribute('type', 'text')
    fireEvent.change(month, { target: { value: '2027-6' } })
    expect(form.getByRole('status')).toHaveTextContent('Type the month like 2027-06.')
    fireEvent.change(month, { target: { value: '2077-06' } })
    expect(form.getByRole('status')).toHaveTextContent('Pick a month within 50 years.')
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
