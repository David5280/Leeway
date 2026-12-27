// Tracking a charge as a bill from its sheet, and the bill it pays once one does.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { category, fakeServer, renderSignedIn, transaction } from '../../test/fake'
import { TransactionSheet } from './TransactionSheet'

afterEach(() => vi.unstubAllGlobals())

const utilities = category('Utilities')
const power = transaction({
  ...{ id: 't1', date: '2026-01-31', name: 'ACME POWER CO 8812', merchantName: 'Acme Power' },
  ...{ displayName: 'Acme Power', amountCents: 36_180, categoryId: utilities.id },
})

/** Opens a transaction's sheet, on a server where it pays this bill. */
function open(tx = power, bill: { id: string; name: string } | null = null) {
  const server = fakeServer({
    list_transactions: () => ({ transactions: [tx], total: 1 }),
    bill_of_transaction: () => bill,
    create_bill: (input) => input,
  })
  renderSignedIn(
    <TransactionSheet
      initial={tx}
      categories={[utilities]}
      onOpen={() => undefined}
      onClose={() => undefined}
    />,
  )
  return server
}

const track = () => screen.queryByRole('button', { name: /Track as a bill/ })

describe('a charge no bill tracks', () => {
  it('becomes a bill due a month on, filled in from the charge', async () => {
    const server = open()
    await userEvent.click(await screen.findByRole('button', { name: /Track as a bill/ }))
    const form = within(screen.getByRole('form', { name: 'New bill' }))
    expect(form.getByRole('textbox', { name: 'Amount' })).toHaveValue('361.80')
    await userEvent.type(form.getByLabelText('Average over a year'), '239')
    await userEvent.click(form.getByRole('button', { name: 'Add bill' }))
    await waitFor(() =>
      expect(server.actions('create_bill')).toMatchObject([
        {
          ...{ name: 'Acme Power', amountCents: 36_180, averageCents: 23_900 },
          ...{ cadence: 'month', anchorDate: '2026-02-28', matchPattern: 'Acme Power' },
          categoryId: utilities.id,
        },
      ]),
    )
    // Back on the details once it is added.
    expect(await screen.findByRole('region', { name: 'Category' })).toBeVisible()
  })

  it('goes back without adding one', async () => {
    const server = open()
    await userEvent.click(await screen.findByRole('button', { name: /Track as a bill/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByRole('region', { name: 'Category' })).toBeVisible()
    expect(server.actions('create_bill')).toEqual([])
  })

  it('is not offered for money in', async () => {
    const server = open(transaction({ ...power, amountCents: -500 }))
    await waitFor(() => expect(server.actions('bill_of_transaction')).toHaveLength(1))
    expect(track()).toBeNull()
  })
})

describe('a charge that pays a bill', () => {
  it('links to the bill, and offers no second one', async () => {
    open(power, { id: 'b1', name: 'Power' })
    expect(await screen.findByRole('link', { name: 'Power' })).toHaveAttribute(
      'href',
      '/spending/bills?bill=b1',
    )
    expect(track()).toBeNull()
  })
})
