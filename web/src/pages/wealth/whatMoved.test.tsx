import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { WorthMoves } from '../../lib/worthMoves'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { worthMoves } from '../../test/worth'
import { WhatMovedCard } from './WhatMoved'

function show(moves: WorthMoves | null) {
  const server = fakeServer({ get_worth_moves: () => moves })
  return { server, ...renderSignedIn(<WhatMovedCard />) }
}

describe("Wealth's What moved it", () => {
  it('tells the market from the owner, draws each part, and leads to what clears the debts', async () => {
    show(worthMoves())
    const card = await screen.findByRole('region', { name: 'What moved it' })
    expect(card).toHaveTextContent(
      'The market added $6,000. Without it, you would be $4,000 behind where you were.',
    )
    const rows = within(card).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Oct 1, 2026$80,000',
      'The market+$6,000',
      'Cash in the bank+$500',
      'Cards and loans−$4,500',
      'Today$82,000',
    ])
    expect(rows[1]!.querySelector('.move-in')).toHaveStyle({ marginLeft: '0%' })
    expect(rows[3]!.querySelector('.move-problem')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'See what clears your debts' })).toHaveAttribute(
      'href',
      '/plan/cards',
    )
  })

  it('offers no way to clear them when what is owed went down', async () => {
    show(worthMoves({ owedCents: 100_000 }))
    await screen.findByRole('region', { name: 'What moved it' })
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('is not there without investments', async () => {
    const { server, container } = show(null)
    await waitFor(() => expect(server.actions('get_worth_moves')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })
})
