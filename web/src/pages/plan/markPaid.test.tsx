import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Bill } from '../../api/client'
import { failing } from '../../test/fake'
import { bill, planServer, renderPlanning } from '../../test/planning'

// A loan due the 5th with no match text, tracked before it was due, so
// on the 17th it is overdue: Leeway saw no payment for it.
const loan = bill({
  name: 'Loan',
  amountCents: 64025,
  anchorDate: '2026-11-05',
  trackedOn: '2026-11-01',
})
const phone = bill({ name: 'Phone', amountCents: 6000, anchorDate: '2026-11-20' })

/** The bills section with these bills; Mark paid succeeds unless routes say otherwise. */
function serve(bills: Bill[], routes = {}) {
  return planServer(
    {
      list_bills: () => ({
        bills,
        monthlyCents: 0,
        subscriptionsMonthlyCents: 0,
        ended: [],
        cardPayments: [],
      }),
      list_categories: () => [],
      find_recurring: () => [],
      mark_bill_paid: () => ({ ...loan, status: 'paid' }),
    },
    routes,
  )
}

/** Opens a bill's form from its row. */
async function open(name: RegExp) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name }))
  return user
}

const notice = () => screen.queryByRole('group', { name: 'No payment found' })

describe('Mark paid', () => {
  it('closes an overdue bill Leeway saw no payment for, and says how to have it found', async () => {
    const server = serve([loan])
    renderPlanning('/spending/bills')
    const user = await open(/Loan/)
    const box = within(notice()!)
    expect(box.getByText(/No payment found/)).toHaveTextContent(
      'No payment found for the Nov 5 due date, so it is still held back from safe to spend. ' +
        'Add words to Match payments by below, or pick a category, and Leeway will spot the next payment itself.',
    )
    await user.click(box.getByRole('button', { name: 'Mark paid' }))
    await waitFor(() => expect(server.actions('mark_bill_paid')).toEqual([{ id: loan.id }]))
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Edit Loan' })).toBeNull())
  })

  it('leaves out the match text tip for a bill that already has one', async () => {
    serve([{ ...loan, matchPattern: 'lender' }])
    renderPlanning('/spending/bills')
    await open(/Loan/)
    expect(notice()).toHaveTextContent(/held back from safe to spend\.Mark paid$/)
  })

  it('says a bill with a category is found by its category and amount', async () => {
    serve([{ ...loan, categoryId: 'debt' }])
    renderPlanning('/spending/bills')
    await open(/Loan/)
    expect(notice()).toHaveTextContent(
      'Leeway counts the next payment filed under its category at exactly this amount.',
    )
  })

  it('is not offered for a bill that is not overdue', async () => {
    serve([phone])
    renderPlanning('/spending/bills')
    await open(/Phone/)
    expect(screen.getByRole('form', { name: 'Edit Phone' })).toBeInTheDocument()
    expect(notice()).toBeNull()
  })

  it('keeps the form open and says why when marking fails', async () => {
    serve([loan], { '/api/actions/mark_bill_paid': failing('Bill not found') })
    renderPlanning('/spending/bills')
    const user = await open(/Loan/)
    await user.click(screen.getByRole('button', { name: 'Mark paid' }))
    expect(await within(notice()!).findByText('Bill not found')).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Edit Loan' })).toBeInTheDocument()
  })
})
