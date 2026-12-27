import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fakeServer, renderSignedIn } from '../test/fake'
import { exampleHorizon } from '../test/horizon'
import { payWith } from '../test/payWith'
import { HorizonPage } from './HorizonPage'
import { freeWays, type PayWith } from './payWith'

/** Home with a price typed into the splurge box. */
async function buy(price: string, ways: PayWith) {
  const server = fakeServer({
    get_horizon: () => exampleHorizon(),
    list_alerts: () => [],
    get_pay_with: () => ways,
  })
  renderSignedIn(<HorizonPage />, { route: '/horizon' })
  fireEvent.change(await screen.findByRole('textbox', { name: 'Want to buy something?' }), {
    target: { value: price },
  })
  return server
}

describe('how to pay for a splurge', () => {
  it('names what costs nothing, and what a card with a balance would add', async () => {
    await buy('200', payWith())
    expect(await screen.findByText(/Pay with Everyday card or checking/)).toHaveTextContent(
      /on Old card it costs \$4\.66 a month until it is paid off\.$/,
    )
  })

  it('leaves it out when every card is free', async () => {
    const server = await buy('200', payWith({ charging: [] }))
    await waitFor(() => expect(server.actions('get_pay_with')).toHaveLength(1))
    expect(screen.getByRole('status')).not.toHaveTextContent('Pay with')
  })

  it('is not asked while the money is not there', async () => {
    const server = await buy('5000', payWith())
    expect(screen.getByRole('status')).toHaveTextContent('Not before Mar 20.')
    expect(server.actions('get_pay_with')).toHaveLength(0)
  })
})

describe('freeWays', () => {
  const [everyday] = payWith().free
  it('lists the free ways to pay in words', () => {
    expect(freeWays(payWith())).toBe('Everyday card or checking')
    expect(freeWays(payWith({ free: [everyday!, { ...everyday!, name: 'Beta' }] }))).toBe(
      'Everyday card, Beta or checking',
    )
    expect(freeWays(payWith({ free: [] }))).toBe('checking')
    expect(freeWays(payWith({ free: [], checking: false }))).toBeNull()
  })
})
