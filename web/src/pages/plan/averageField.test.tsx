import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bill, planServer, renderPlanning } from '../../test/planning'

afterEach(() => vi.unstubAllGlobals())

const power = bill({
  name: 'Power',
  amountCents: 38_000,
  averageCents: 24_000,
  anchorDate: '2026-12-28',
})

/** Opens the power bill's form, and answers it with what the server was sent. */
async function openPower() {
  const server = planServer({
    list_bills: () => ({
      ...{ bills: [power], ended: [], cardPayments: [] },
      ...{ monthlyCents: 24_000, subscriptionsMonthlyCents: 0 },
    }),
    list_categories: () => [],
    find_recurring: () => [],
    update_bill: (input) => ({ ...power, ...input }),
  })
  renderPlanning(`/spending/bills?bill=${power.id}`)
  const form = within(await screen.findByRole('form', { name: 'Edit Power' }))
  return { server, form, average: form.getByLabelText('Average over a year') }
}

describe('a bill that swings with the season', () => {
  it('keeps what it averages over a year beside what the next one is', async () => {
    const { server, form, average } = await openPower()
    expect(average).toHaveValue('240')
    await userEvent.clear(average)
    await userEvent.type(average, '245.50')
    await userEvent.click(form.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(server.actions('update_bill')).toMatchObject([{ averageCents: 24_550 }]),
    )
  })

  it('is steady once it is left empty', async () => {
    const { server, form, average } = await openPower()
    await userEvent.clear(average)
    await userEvent.click(form.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(server.actions('update_bill')).toMatchObject([{ averageCents: null }]),
    )
  })

  it('waits for an amount it can read', async () => {
    const { form, average } = await openPower()
    await userEvent.clear(average)
    await userEvent.type(average, 'about 200')
    expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
    await userEvent.tab()
    expect(form.getByText("Couldn't read that amount.")).toBeVisible()
  })
})
