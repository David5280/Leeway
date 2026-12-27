// Wealth's Investment mix: the line on where most of it sits and what is
// worth knowing beyond that, the strip and rows by kind of asset, and
// nothing at all before a bank shares any holdings.

import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { InvestmentMixCard } from './InvestmentMixCard'
import { mixLead, mixNote, mixParts, type MixPart } from './investmentMix'

afterEach(() => vi.unstubAllGlobals())

/** One kind of asset in the mix, with no known gain unless given one. */
function part(assetClass: MixPart['assetClass'], percent: number, gainPercent?: number): MixPart {
  const valueCents = percent * 1_000
  const gain =
    gainPercent === undefined
      ? null
      : { gainCents: 0, costBasisCents: valueCents, percent: gainPercent, unknownCost: 0 }
  return { assetClass, valueCents, percent, holdings: 1, gain }
}

/** get_investments' totals around a mix. */
function totals(mix: MixPart[]) {
  return {
    accounts: 1,
    valueCents: mix.reduce((sum, one) => sum + one.valueCents, 0) - 5_000,
    balanceCents: mix.reduce((sum, one) => sum + one.valueCents, 0),
    gain: null,
    year: { incomeCents: 0, addedCents: 0, feesCents: 0 },
    largest: [],
    mix,
  }
}

describe('the investment mix card', () => {
  it('leads with the two biggest kinds and how single stocks are doing, then a row a kind', async () => {
    const mix = [
      part('us_stocks', 69),
      part('international_stocks', 29),
      part('single_stocks', 2, -23),
    ]
    fakeServer({ get_investments: () => ({ accounts: [], totals: totals(mix) }) })
    renderSignedIn(<InvestmentMixCard />)
    const card = await screen.findByRole('region', { name: 'Investment mix' })
    expect(within(card).getByText(/you have invested/).textContent).toBe(
      'Of the $1,000 you have invested, 69% in US stock funds and 29% in international stock funds. Single stocks are 2% of it, down 23% on what you paid.',
    )
    expect(within(card).getByText('Single stocks')).toBeVisible()
    expect(within(card).getByText(/sorted by what their names say/)).toBeVisible()
  })

  it('shows nothing before a bank shares holdings, or while none is worth anything', async () => {
    fakeServer({ get_investments: () => ({ accounts: [], totals: null }) })
    const first = renderSignedIn(<InvestmentMixCard />)
    await waitFor(() => expect(first.container).toBeEmptyDOMElement())
    first.unmount()

    fakeServer({ get_investments: () => ({ accounts: [], totals: totals([]) }) })
    const { container } = renderSignedIn(<InvestmentMixCard />)
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})

describe('what the mix says', () => {
  it('names one kind alone, and says when all of it is in stocks', () => {
    const mix = [part('us_stocks', 100)]
    expect(mixLead(mix)).toBe('100% in US stock funds')
    expect(mixNote(mix)).toBe('All of it is in stocks, with none in bonds or cash.')
  })

  it('says a share that rounds to nothing is under 1%, as its row does', () => {
    const mix = [part('us_stocks', 100), part('single_stocks', 0, 40)]
    expect(mixLead(mix)).toBe('100% in US stock funds and <1% in single stocks')
    expect(mixNote(mix)).toBe('Single stocks are <1% of it, up 40% on what you paid.')
  })

  it('says single stocks are up, and nothing more for a mix with bonds or cash', () => {
    expect(mixNote([part('us_stocks', 90), part('single_stocks', 10, 4.5)])).toBe(
      'Single stocks are 10% of it, up 4.5% on what you paid.',
    )
    expect(mixNote([part('mixed', 80), part('bonds', 15), part('cash', 5)])).toBeNull()
    // Single stocks with no known cost say nothing about their gain.
    expect(mixNote([part('bonds', 90), part('single_stocks', 10)])).toBeNull()
  })

  it('gives every kind its own name and color in the strip', () => {
    const kinds: MixPart['assetClass'][] = [
      'us_stocks',
      'international_stocks',
      'single_stocks',
      'mixed',
      'bonds',
      'cash',
      'crypto',
      'other',
    ]
    const parts = mixParts(kinds.map((kind) => part(kind, 12)))
    expect(new Set(parts.map((one) => one.label)).size).toBe(kinds.length)
    expect(new Set(parts.map((one) => one.color)).size).toBe(kinds.length)
    expect(parts[0]).toMatchObject({ key: 'us_stocks', cents: 12_000, part: 0.12 })
  })
})
