import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { fakeServer, renderSignedIn } from '../../../test/fake'
import { exampleHorizon } from '../../../test/horizon'
import { HorizonPage } from '../../../horizon/HorizonPage'

const GARDEN = {
  ...{ transactionId: 'garden', name: 'Garden Center', amountCents: 60_000, accountId: 'store' },
  ...{ cardName: 'Store Card', date: '2026-03-02', months: 6 },
}

/** Home with a purchase to ask about, until it is answered. */
async function openHome(asked: typeof GARDEN | null) {
  let asking = asked
  const server = fakeServer({
    get_horizon: () => exampleHorizon(),
    list_alerts: () => [],
    list_payment_plans: () => ({ plans: [], asking, purchases: [] }),
    refuse_payment_plan: () => {
      asking = null
      return { refused: true }
    },
  })
  renderSignedIn(<HorizonPage />)
  await screen.findByRole('heading', { level: 1 })
  return server
}

const QUESTION = { name: 'A question about your plan' }

describe('the question about a 0% plan on Home', () => {
  it('is asked where today’s move is, and goes once it is answered', async () => {
    const server = await openHome(GARDEN)
    const question = await screen.findByRole('region', QUESTION)
    expect(question).toHaveTextContent('Is your $600 at Garden Center on a 6 month 0% plan?')
    expect(question).toHaveTextContent('If it is, less has to go to that card now.')
    await userEvent.click(within(question).getByRole('button', { name: 'No, it isn’t' }))
    expect(server.actions('refuse_payment_plan')).toEqual([{ transactionId: 'garden' }])
    await waitFor(() => expect(screen.queryByRole('region', QUESTION)).toBeNull())
  })

  it('is not there with nothing to ask', async () => {
    const server = await openHome(null)
    await waitFor(() => expect(server.actions('list_payment_plans')).toHaveLength(1))
    expect(screen.queryByRole('region', QUESTION)).toBeNull()
  })
})
