import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { PayWith } from '../../../lib/payWith'
import { fakeServer, renderSignedIn } from '../../../test/fake'
import { payWith } from '../../../test/payWith'
import { WhatToPayWithCard } from './WhatToPayWith'

function show(ways: PayWith) {
  const server = fakeServer({ get_pay_with: () => ways })
  return { server, ...renderSignedIn(<WhatToPayWithCard />) }
}

const card = () => screen.findByRole('region', { name: 'What to pay with' })

describe('What to pay with, on paying off your debts', () => {
  it('says what to use, what the wrong card costs a year, and draws a usual month', async () => {
    show(payWith())
    const said = await card()
    expect(said).toHaveTextContent('Use Everyday card or checking for now')
    expect(said).toHaveTextContent('What you usually put there costs at least $168 a year')
    expect(said).toHaveTextContent('A free card stays free only while')
    const [old, everyday] = within(said).getAllByRole('listitem')
    expect(old).toHaveTextContent('Old card$1,200Charges from day one: $2.33 a month on each $100')
    expect(old!.querySelector('.move-problem')).toHaveStyle({ width: '100%' })
    expect(everyday).toHaveTextContent('Everyday card$600Free if you pay $1,800.00 by Apr 4')
    expect(everyday!.querySelector('.move-in')).toHaveStyle({ width: '50%' })
  })

  it('leaves out what a free card asks for with none', async () => {
    show(payWith({ free: [] }))
    expect(await card()).not.toHaveTextContent('stays free only')
  })

  it('is not there while no card charges', async () => {
    const { server, container } = show(payWith({ charging: [], yearlyCents: 0 }))
    await waitFor(() => expect(server.actions('get_pay_with')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })
})
