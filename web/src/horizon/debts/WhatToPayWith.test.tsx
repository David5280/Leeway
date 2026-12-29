import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { payWith, payWithBills } from '../../test/payWith'
import { billPath } from '../../lib/calendar'
import type { PayWith } from '../../lib/payWith'
import { WhatToPayWith } from './WhatToPayWith'

function show(ways: PayWith) {
  const server = fakeServer({ get_pay_with: () => ways })
  renderSignedIn(<WhatToPayWith />)
  return server
}

const section = () => screen.findByRole('region', { name: 'What to pay with' })
const barOf = (row: HTMLElement) => row.querySelector<HTMLElement>('.hz-bar')!

describe('WhatToPayWith', () => {
  it('names the ways that cost nothing, and what the others cost in a year', async () => {
    show(payWith())
    const said = await section()
    expect(said).toHaveTextContent('Use Everyday card or checking for now')
    expect(said).toHaveTextContent(
      'What you usually put there costs at least $168 a year, even if you pay',
    )
    expect(said).toHaveTextContent('stays free only while you pay the amount shown by its day')
  })

  it('draws the usual month card by card on one scale, with what each costs', async () => {
    show(payWith())
    const [old, everyday] = within(await section()).getAllByRole('listitem')
    expect(old).toHaveTextContent('Old card$1,200Charges from day one: $2.33 a month on each $100')
    expect(barOf(old!)).toHaveClass('hz-owe')
    expect(barOf(old!)).toHaveStyle({ width: '100%' })
    expect(everyday).toHaveTextContent('Everyday card$600Free if you pay $1,800.00 by Apr 4')
    expect(barOf(everyday!)).toHaveClass('hz-save')
    expect(barOf(everyday!)).toHaveStyle({ width: '50%' })
  })

  it('gives no date for a free card with its statement paid', async () => {
    const [everyday] = payWith().free
    show(payWith({ free: [{ ...everyday!, statementCents: 0, payBy: null }] }))
    expect(await section()).toHaveTextContent('Free while you pay each statement in full')
  })

  it('asks for a missing rate, and gives no yearly cost without one', async () => {
    const [old] = payWith().charging
    const unknown = { ...old!, aprPercent: null, perHundredCents: null, yearlyCents: null }
    show(payWith({ charging: [unknown], free: [], yearlyCents: 0 }))
    const said = await section()
    expect(said).toHaveTextContent('Use checking for now')
    expect(said).toHaveTextContent('Add its rate below')
    expect(said).not.toHaveTextContent('a year')
    expect(said).not.toHaveTextContent('stays free only')
  })

  it('names the bills that go on it, each a tap from its page, while there is a free way to pay', async () => {
    show(payWithBills())
    const said = await section()
    expect(said).toHaveTextContent(
      'Start with the bills that go there: Insurance and Music, about $131 a month. Change how each is paid once, and it stops costing interest.',
    )
    expect(within(said).getByRole('link', { name: 'Insurance' })).toHaveAttribute(
      'href',
      billPath('insurance'),
    )
  })

  it('says so when no way to pay is free', async () => {
    show(payWithBills({ free: [], checking: false }))
    const said = await section()
    expect(said).toHaveTextContent('Every card you have charges from day one')
    expect(said).not.toHaveTextContent('Start with the bills')
  })

  it('is not there while no card charges', async () => {
    const server = show(payWith({ charging: [], yearlyCents: 0 }))
    await waitFor(() => expect(server.actions('get_pay_with')).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
