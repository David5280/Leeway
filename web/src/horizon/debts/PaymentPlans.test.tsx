import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Output } from '../../api/client'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { PaymentPlans } from './PaymentPlans'

type Plans = Output<'list_payment_plans'>

const COUCH: Plans['plans'][number] = {
  ...{ id: 'couch', accountId: 'store', name: 'Couch Shop', cardName: 'Store Card' },
  ...{ amountCents: 120_000, months: 12, startedOn: '2026-01-06', monthlyCents: 10_000 },
  ...{ paymentsLeft: 9, laterCents: 90_000, lastDueOn: '2026-12-05' },
}

const purchase = (transactionId: string, name: string, amountCents: number) => ({
  ...{ transactionId, name, amountCents, accountId: 'store', cardName: 'Store Card' },
  date: '2026-03-02',
})
const GARDEN = purchase('garden', 'Garden Center', 60_000)
const BIKE = purchase('bike', 'Bike Shop', 45_000)

function show(fields: Partial<Plans>) {
  const server = fakeServer({
    list_payment_plans: () => ({ plans: [], asking: null, purchases: [], ...fields }),
    add_payment_plan: () => COUCH,
    remove_payment_plan: () => ({ removed: true }),
    refuse_payment_plan: () => ({ refused: true }),
  })
  renderSignedIn(<PaymentPlans />)
  return server
}

const section = () => screen.findByRole('region', { name: '0% payment plans' })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('PaymentPlans', () => {
  it('shows how far along a plan is, what is left and when it ends', async () => {
    show({ plans: [COUCH] })
    const said = await section()
    expect(said).toHaveTextContent('Couch Shop, $1,200 on Store Card')
    expect(said).toHaveTextContent(
      '$100 a month, with $900 to go in 9 more payments, the last in Dec 2026.',
    )
    const months = within(said).getByRole('img', { name: '3 of 12 payments asked for' })
    expect(months.children).toHaveLength(12)
    expect(months.querySelectorAll('.hz-asked')).toHaveLength(3)
    // Nothing to mark, so no way to is offered.
    expect(screen.queryByRole('button', { name: 'Mark a purchase as on one' })).toBeNull()
  })

  it('says no last month the bank gave no date for', async () => {
    show({ plans: [{ ...COUCH, lastDueOn: null, paymentsLeft: 1 }] })
    expect(await section()).toHaveTextContent('to go in 1 more payment.')
  })

  it('takes one off', async () => {
    const server = show({ plans: [COUCH] })
    await section()
    press('Not on a plan')
    await waitFor(() => expect(server.actions('remove_payment_plan')).toEqual([{ id: 'couch' }]))
  })

  it('asks about a purchase a minimum gives away, and keeps it on a yes', async () => {
    const server = show({ asking: { ...GARDEN, months: 6 }, purchases: [GARDEN] })
    const said = await section()
    expect(said).toHaveTextContent('Is your $600 at Garden Center on a 6 month 0% plan?')
    expect(said).toHaveTextContent('the minimum payment on Store Card adds up as if it were')
    press('Yes, it is')
    await waitFor(() =>
      expect(server.actions('add_payment_plan')).toEqual([
        {
          ...{ accountId: 'store', name: 'Garden Center', amountCents: 60_000, months: 6 },
          startedOn: '2026-03-02',
        },
      ]),
    )
  })

  it('stops asking on a no', async () => {
    const server = show({ asking: { ...GARDEN, months: 6 }, purchases: [GARDEN] })
    await section()
    press('No, it isn’t')
    await waitFor(() =>
      expect(server.actions('refuse_payment_plan')).toEqual([{ transactionId: 'garden' }]),
    )
  })

  it('marks a purchase the owner picks, over the months they give', async () => {
    const server = show({ purchases: [GARDEN, BIKE] })
    await section()
    press('Mark a purchase as on one')
    fireEvent.change(screen.getByLabelText('Purchase'), { target: { value: 'bike' } })
    fireEvent.change(screen.getByLabelText('Months'), { target: { value: '18' } })
    press('Mark it')
    await waitFor(() =>
      expect(server.actions('add_payment_plan')).toMatchObject([{ name: 'Bike Shop', months: 18 }]),
    )
    // Closed again once it is kept.
    await screen.findByRole('button', { name: 'Mark a purchase as on one' })
  })

  it('offers each purchase by what it cost, where and when', async () => {
    show({ purchases: [GARDEN] })
    await section()
    press('Mark a purchase as on one')
    expect(screen.getByRole('option', { name: '$600, Garden Center, Mar 2' })).toBeVisible()
  })

  it('is not there with nothing to show or mark', async () => {
    const server = show({})
    await waitFor(() => expect(server.actions('list_payment_plans')).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
