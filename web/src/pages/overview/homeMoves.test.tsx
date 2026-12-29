// "Money you could keep" on Home: the best moves outside the paycheck, with
// the math behind the first in its sheet.

import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BestMove } from '../../lib/bestMoves'
import {
  BEST_MOVES,
  CARD_FEE,
  FEE,
  FREE_CARD,
  QUOTE,
  REFUND,
  SELL,
  TRANSFER,
} from '../../test/bestMoves'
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
      'Pay debt with your investmentsSell $1,000 of them, retirement aside. Kept that long, it might earn $80 to $170. If spending stays as it is, the debt lasts longer: $900 saved, beside $120 to $260.$600less interest on your budgets',
      'Monthly charge, Old CheckingClose the account, or ask the bank what waives it.$144a year',
      'Get quotes for your insuranceAcme Insurance is $200 a month, up from $160 about a year ago. Part of that can be a change you made, like a different car or more cover. A quote is free.$480more a year',
    ])
    expect(await card()).toHaveTextContent('Tap for 1 more.')
  })

  it('opens the math behind the first, and the way to each of the others', async () => {
    show(BEST_MOVES)
    const sheet = await openSheet()
    expect(sheet).toHaveTextContent('Interest saved on your budgets')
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
    [FREE_CARD, 'Interest on a usual month of purchases', '$10.00'],
    [FEE, 'In the last year', '$144'],
    [QUOTE, 'More a year', '$480'],
    [CARD_FEE, 'What holding it cost', '$250'],
    [TRANSFER, 'Saved', '$200'],
    [REFUND, 'Interest if it comes Apr 20 again', '$90'],
  ])('adds up when it is the only one: %#', async (move, label, amount) => {
    show([move])
    expect(await card()).not.toHaveTextContent('more.')
    const sheet = await openSheet()
    expect(sheet).toHaveTextContent(label)
    expect(sheet).toHaveTextContent(amount)
  })

  it('says what a sale saves at each pace, and what it can mean for taxes', async () => {
    show([{ ...SELL, gainCents: -5_000, lossCountsBy: '2026-12-31' } as BestMove])
    expect(await card()).toHaveTextContent('Sold by Dec 31, a loss can lower this year’s taxes.')
    expect(await openSheet()).toHaveTextContent(
      'It saves less the sooner your debt is gone. If spending stays as it is, it saves $900, beside $120 to $260 left invested that long. Sold by Dec 31, a loss can lower this year’s taxes.',
    )
  })

  it('says what filing early could do, and that no refund is certain', async () => {
    show([REFUND])
    expect(await card()).toHaveTextContent(
      'File your taxes earlyYour last refund, $1,400, came Apr 20. File online once every W-2 is in, and the next could land around Feb 22. One like it, put to your debt, ends it 3 months sooner. It may be more or less this time.$90less interest',
    )
    expect(await openSheet()).toHaveTextContent(
      'No refund is certain, so no plan here counts on one.',
    )
    cleanup()
    show([{ ...REFUND, monthsWith: 14 } as BestMove])
    expect(await card()).not.toHaveTextContent('sooner')
    cleanup()
    const mayBeTaxed = { amountCents: 800_000, cameOn: '2026-05-06' }
    show([{ ...REFUND, mayBeTaxed } as BestMove])
    expect(await card()).toHaveTextContent(
      'If the $8,000 that came in May 6 was from a retirement account, tax on it could shrink the refund or leave you owing.',
    )
  })

  it('says only the budgets while the usual spending is not known', async () => {
    show([{ ...SELL, asUsual: null } as BestMove])
    expect(await card()).not.toHaveTextContent('If spending stays')
    const sheet = await openSheet()
    expect(sheet).not.toHaveTextContent('If spending stays')
    expect(sheet).toHaveTextContent('Tax on a sale is not counted.')
  })

  it('says which cards to keep new purchases off, and what costs nothing instead', async () => {
    show([FREE_CARD])
    expect(await card()).toHaveTextContent(
      'Keep new purchases off Old CardIt carries a balance, and most cards then charge interest from the day you buy. Use Paid Card or checking for now.$120a year at least',
    )
    cleanup()
    const charging = ['Old Card', 'Store Card'].map((name) => ({ accountId: name, name }))
    show([{ ...FREE_CARD, charging } as BestMove])
    expect(await card()).toHaveTextContent(
      'Keep new purchases off Old Card and Store CardThey carry a balance',
    )
  })

  it("says when a card's next fee comes and what it gave back", async () => {
    show([CARD_FEE])
    expect(await card()).toHaveTextContent(
      "Drop the yearly fee on Acme Travel CardIts $370 fee comes around Apr 9, and it gave back $120 in credits this past year. If its points and perks aren't worth the rest to you, ask the bank to change it.$250a year after credits",
    )
  })

  it('is not there with nothing worth doing', async () => {
    const server = show([])
    await expect.poll(() => server.actions('get_best_moves')).toHaveLength(1)
    expect(screen.queryByRole('region')).toBeNull()
  })
})
