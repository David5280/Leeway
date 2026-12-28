import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { movesOf, type WorthMoves } from './moves'
import { WhatMoved } from './WhatMoved'

/** Investments grew by more than the cards did, so the total hides them. */
const worth = (fields: Partial<WorthMoves> = {}): WorthMoves => ({
  ...{ since: '2026-10-01', beforeCents: 8_000_000, nowCents: 8_200_000 },
  ...{ marketCents: 600_000, addedCents: 0, cashCents: 50_000 },
  ...{ owedCents: -450_000, otherCents: 0, unseenDeposits: false },
  ...fields,
})

function show(moves: WorthMoves | null) {
  const server = fakeServer({ get_worth_moves: () => moves })
  const { container } = renderSignedIn(<WhatMoved />)
  return { server, container }
}

describe('WhatMoved', () => {
  it('tells the market from the owner, then each part from then to now', async () => {
    show(worth())
    const block = await screen.findByRole('region', { name: 'What moved it' })
    expect(block).toHaveTextContent(
      'The market added $6,000. Without it, you would be $4,000 behind where you were.',
    )
    const rows = within(block).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Oct 1, 2026$80,000',
      'The market+$6,000',
      'Cash in the bank+$500',
      'Cards and loans−$4,500',
      'Today$82,000',
    ])
  })

  it('says it plainly when the market fell and the owner made up for it', async () => {
    show(worth({ nowCents: 8_100_000, marketCents: -100_000, cashCents: 200_000, owedCents: 0 }))
    expect(await screen.findByRole('region')).toHaveTextContent(
      'The market took $1,000. Without it, you would be $2,000 ahead of where you were.',
    )
  })

  it('says when all of it was the market, and when some of that can be deposits', async () => {
    show(worth({ marketCents: 200_000, cashCents: 0, owedCents: 0, unseenDeposits: true }))
    expect(await screen.findByRole('region')).toHaveTextContent(
      'The market added $2,000, counting anything put in that your bank doesn’t show. Without it, you would be right where you were.',
    )
  })

  it('is not there without investments', async () => {
    const { server, container } = show(null)
    await waitFor(() => expect(server.actions('get_worth_moves')).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })
})

describe('movesOf', () => {
  const steps = (moves: WorthMoves) =>
    movesOf(moves).map(({ fromPercent, widthPercent }) => [fromPercent, widthPercent])

  it('starts each step where the last one ended, on one scale', () => {
    const parts = { marketCents: 800_000, cashCents: 200_000, owedCents: -500_000 }
    expect(steps(worth(parts))).toEqual([
      [0, 80],
      [80, 20],
      [50, 50],
    ])
  })

  it('makes room for a step below where it began', () => {
    const parts = { marketCents: -500_000, cashCents: 0, owedCents: 1_000_000 }
    expect(steps(worth(parts))).toEqual([
      [0, 50],
      [0, 100],
    ])
  })

  it('has no steps when nothing moved', () => {
    expect(steps(worth({ marketCents: 0, cashCents: 0, owedCents: 0 }))).toEqual([])
  })
})
