import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { paths } from '../../routes'
import { renderSignedIn } from '../../test/fake'
import { BesideLast } from './BesideLast'
import type { YearBeside } from './beside'

const BESIDE: YearBeside = {
  ...{ year: 2026, before: 2025, months: 11 },
  inCents: { now: 6_000_000, before: 5_500_000 },
  outCents: { now: 5_300_000, before: 5_000_000 },
  changed: [
    { categoryId: 'trips', name: 'Trips', nowCents: 450_000, beforeCents: 50_000 },
    { categoryId: 'food', name: 'Food', nowCents: 300_000, beforeCents: 400_000 },
  ],
}

function show(changes: Partial<YearBeside> = {}) {
  renderSignedIn(<BesideLast beside={{ ...BESIDE, ...changes }} />, { route: paths.year() })
  return screen.getByRole('region')
}

describe('BesideLast', () => {
  it('says how much more the year cost, and what moved the most', () => {
    const region = show()
    expect(within(region).getByRole('heading')).toHaveTextContent('2026 cost $3,000 more than 2025')
    expect(region).toHaveTextContent('The same 11 months of each.')
    const totals = within(
      within(region).getByRole('list', { name: '2025 and 2026 in all' }),
    ).getAllByRole('listitem')
    expect(totals.map((total) => total.textContent)).toEqual([
      ...['Went out, 2025$50,000', 'Went out, 2026$53,000'],
      ...['Came in, 2025$55,000', 'Came in, 2026$60,000'],
    ])
    const moves = within(
      within(region).getByRole('list', { name: 'What changed most since 2025' }),
    ).getAllByRole('listitem')
    expect(moves.map((move) => move.textContent)).toEqual([
      'Trips+$4,000$4,500, was $500',
      'Food−$1,000$3,000, was $4,000',
    ])
    expect(within(moves[0]!).getByRole('link')).toHaveAttribute('href', paths.category('trips'))
    // The biggest move fills its side, and the rest are drawn against it.
    const widths = moves.map((move) => move.querySelector<HTMLElement>('.hz-bar')!.style.width)
    expect(widths).toEqual(['100%', '25%'])
  })

  it('says when it cost less', () => {
    const less = { outCents: { now: 4_000_000, before: 5_000_000 }, months: 12, changed: [] }
    const region = show(less)
    expect(within(region).getByRole('heading')).toHaveTextContent(
      '2026 cost $10,000 less than 2025',
    )
    expect(region).toHaveTextContent('All twelve months of both.')
    expect(within(region).queryByRole('list', { name: /changed most/ })).toBeNull()
  })

  it('calls a small difference about the same', () => {
    const region = show({ outCents: { now: 5_050_000, before: 5_000_000 } })
    expect(within(region).getByRole('heading')).toHaveTextContent(
      '2026 cost about the same as 2025',
    )
  })
})
