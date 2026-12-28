// "Money you could keep" on Home: the best moves outside the paycheck, with
// the math behind the first in its sheet.

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BestMove } from '../../lib/bestMoves'
import { BEST_MOVES, FEE, QUOTE, SELL, TRANSFER } from '../../test/bestMoves'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { HomeMoves } from './HomeMoves'

afterEach(() => vi.unstubAllGlobals())

function show(moves: BestMove[]) {
  const server = fakeServer({ get_best_moves: () => moves })
  renderSignedIn(<HomeMoves />)
  return server
}
const card = () => screen.findByRole('region', { name: 'Money you could keep' })

async function openSheet() {
  await userEvent.click(within(await card()).getByRole('button'))
  return screen.getByRole('dialog', { name: 'Money you could keep' })
}

describe('HomeMoves', () => {
  it('shows the first three, each with why and what its amount is', async () => {
    show(BEST_MOVES)
    const rows = (await card()).querySelectorAll('.list-row')
    expect([...rows].map((row) => row.textContent)).toEqual([
      'Pay debt with your investmentsSell $1,000 of them, retirement aside. Kept, it might earn $80 to $170.$600less interest',
      'Monthly charge, Old CheckingClose the account, or ask the bank what waives it.$144a year',
      'Get quotes for your insuranceAcme Insurance is $200 a month, up from $160 about a year ago. A quote is free.$480more a year',
    ])
    expect(await card()).toHaveTextContent('Tap for 1 more.')
  })

  it('opens the math behind the first, and the way to each of the others', async () => {
    show(BEST_MOVES)
    const sheet = await openSheet()
    expect(sheet).toHaveTextContent('Interest saved')
    expect(sheet).toHaveTextContent('Ahead even then')
    expect(sheet).toHaveTextContent('$430')
    expect(
      within(sheet)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/accounts/a1', '/spending/bills', '/plan/cards', '/plan/cards'])
    expect(sheet).toHaveTextContent(
      'If you qualify. What a card at 0% for 15 months, for a 3% fee, would save.',
    )
  })

  it.each([
    [FEE, 'In the last year', '$144'],
    [QUOTE, 'More a year', '$480'],
    [TRANSFER, 'Saved', '$200'],
  ])('adds up when it is the only one: %#', async (move, label, amount) => {
    show([move])
    expect(await card()).not.toHaveTextContent('more.')
    const sheet = await openSheet()
    expect(sheet).toHaveTextContent(label)
    expect(sheet).toHaveTextContent(amount)
  })

  it('says a loss can lower taxes only when there is one', async () => {
    show([{ ...SELL, gainCents: -5_000 } as BestMove])
    expect(await card()).toHaveTextContent('They are down, and a loss can lower your taxes.')
  })

  it('is not there with nothing worth doing', async () => {
    const server = show([])
    await expect.poll(() => server.actions('get_best_moves')).toHaveLength(1)
    expect(screen.queryByRole('region')).toBeNull()
  })
})
