// "Money you could keep" on Horizon's Home: the same moves as bars on one scale.

import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BEST_MOVES } from '../test/bestMoves'
import { fakeServer, renderSignedIn } from '../test/fake'
import { BestMoves } from './BestMoves'

afterEach(() => vi.unstubAllGlobals())

describe('BestMoves', () => {
  it('draws each against the biggest, fainter while it takes an offer or a quote', async () => {
    fakeServer({ get_best_moves: () => BEST_MOVES })
    renderSignedIn(<BestMoves />)
    const rows = within(await screen.findByRole('list')).getAllByRole('listitem')
    const bars = rows.map((row) => row.querySelector<HTMLElement>('.hz-bar')!)
    expect(bars.map((bar) => bar.style.width)).toEqual(['100%', '24%', '80%', '33.3333%'])
    expect(bars.map((bar) => bar.classList.contains('hz-longer'))).toEqual([
      ...[false, false],
      ...[true, true],
    ])
    expect(rows[2]).toHaveTextContent('$480More a year. Acme Insurance is $200 a month')
    expect(within(rows[1]!).getByRole('link')).toHaveAttribute('href', '/accounts/a1')
  })

  it('is not there with nothing worth doing', async () => {
    const server = fakeServer({ get_best_moves: () => [] })
    renderSignedIn(<BestMoves />)
    await expect.poll(() => server.actions('get_best_moves')).toHaveLength(1)
    expect(screen.queryByRole('region')).toBeNull()
  })
})
