import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Output } from '../../api/client'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { WorthItsFee } from './WorthItsFee'

type YearFee = Output<'get_card_year_fees'>[number]

const card = (fields: Partial<YearFee> = {}): YearFee => ({
  ...{ accountId: 'travel', accountName: 'Travel card', feeCents: 60_000, beforeCents: 45_000 },
  ...{ paidOn: '2025-05-01', nextOn: '2026-05-01', creditsCents: 25_000, costCents: 35_000 },
  credits: [
    { name: 'Travel Credit', totalCents: 15_000, count: 2, lastOn: '2025-12-03' },
    { name: 'Dining Credit', totalCents: 10_000, count: 1, lastOn: '2025-06-13' },
  ],
  ...fields,
})

function show(...cards: YearFee[]) {
  const server = fakeServer({ get_card_year_fees: () => cards })
  const { container } = renderSignedIn(<WorthItsFee />)
  return { server, container }
}

const section = () => screen.findByRole('region', { name: 'Is Travel card worth its fee?' })

describe('WorthItsFee', () => {
  it('says what the fee came to after the credits, and what to do before the next', async () => {
    show(card())
    const said = await section()
    expect(said).toHaveTextContent('It cost you $350 after its credits')
    expect(said).toHaveTextContent(
      'You paid $600 on May 1, 2025, up from $450 the year before, and have had $250 back in credits since.',
    )
    expect(said).toHaveTextContent(
      'The next fee comes around May 1, 2026. If its points and perks aren’t worth $350 a year to you, ask the bank before then',
    )
  })

  it('draws the fee and each credit on one scale', async () => {
    show(card())
    const rows = within(await section()).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'The fee$600',
      'Travel Credit$1502 times, last on Dec 3',
      'Dining Credit$100Once, last on Jun 13',
    ])
    expect(rows[0]!.querySelector('.hz-bar')).toHaveStyle({ width: '100%' })
    expect(rows[1]!.querySelector('.hz-bar')).toHaveStyle({ width: '25%' })
  })

  it('says so with no credits, and with no fee before to compare', async () => {
    show(card({ credits: [], creditsCents: 0, costCents: 60_000, beforeCents: null }))
    const said = await section()
    expect(said).toHaveTextContent('It cost you $600, with no credits back')
    expect(said).toHaveTextContent('You paid $600 on May 1, 2025.')
  })

  it('asks nothing of a card whose credits covered its fee', async () => {
    show(card({ beforeCents: 60_000, creditsCents: 62_000, costCents: -2_000 }))
    const said = await section()
    expect(said).toHaveTextContent('Its credits covered the fee')
    expect(said).toHaveTextContent('on May 1, 2025, and have had $620 back')
    expect(said).not.toHaveTextContent('ask the bank')
  })

  it('is not there without a card that has one', async () => {
    const { server, container } = show()
    await waitFor(() => expect(server.actions('get_card_year_fees')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })
})
