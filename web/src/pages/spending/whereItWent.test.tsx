// Where it went: the period's spending in shares (shares.ts), the line on how
// concentrated it is, and the card on Spending's overview that draws them.

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Budget } from '../../api/client'
import { budgetFor, category } from '../../test/fake'
import { renderSpending, serveSpending } from '../../test/spending'
import { shareText } from '../../lib/money'
import { sharesInsight, spendingShares, type Share } from './shares'

/** A budget where each named category spent the dollars given, and `unsorted` cents need a category. */
function spentIn(dollars: Record<string, number>, unsorted = 0): Budget {
  const list = Object.keys(dollars).map((name) => category(name))
  const totals = list.map((one) => ({ categoryId: one.id, amountCents: dollars[one.name]! * 100 }))
  if (unsorted) totals.push({ categoryId: null as unknown as string, amountCents: unsorted })
  return budgetFor(list, totals)
}

const labels = (shares: Share[]) => shares.map((share) => share.label)

describe('spendingShares', () => {
  it('lists categories biggest first, each with its part of the whole', () => {
    const shares = spendingShares(spentIn({ Fun: 100, Groceries: 300 }))
    expect(labels(shares)).toEqual(['Groceries', 'Fun'])
    expect(shares.map((share) => share.part)).toEqual([0.75, 0.25])
    expect(shares[0]).toMatchObject({ categoryId: 'cat-groceries', cents: 30000 })
  })

  it('puts the categories past the first five together, then what is not yet sorted', () => {
    const shares = spendingShares(
      spentIn({ A: 60, B: 50, C: 40, D: 30, E: 20, F: 10, G: 10 }, 2500),
    )
    expect(labels(shares)).toEqual(['A', 'B', 'C', 'D', 'E', '2 more categories', 'Not yet sorted'])
    expect(shares[5]).toMatchObject({ cents: 2000, color: 'var(--muted)' })
    expect(shares[5]!.categoryId).toBeUndefined()
    expect(shares.reduce((sum, share) => sum + share.part, 0)).toBeCloseTo(1)
  })

  it('names one category past the five as one', () => {
    const shares = spendingShares(spentIn({ A: 6, B: 5, C: 4, D: 3, E: 2, F: 1 }))
    expect(shares.at(-1)!.label).toBe('1 more category')
  })

  it('leaves out a category its refunds outweigh, and is empty with nothing spent', () => {
    expect(labels(spendingShares(spentIn({ Groceries: 50, Returns: -20 })))).toEqual(['Groceries'])
    expect(spendingShares(spentIn({ Groceries: 0 }))).toEqual([])
  })
})

describe('shareText', () => {
  it('rounds to a whole percent, never calling a part that is there 0%', () => {
    expect(shareText(0.344)).toBe('34%')
    expect(shareText(0.004)).toBe('<1%')
  })
})

describe('sharesInsight', () => {
  it('names a category that took half or more', () => {
    expect(sharesInsight(spendingShares(spentIn({ Rent: 60, Fun: 40 })))).toBe(
      'Rent took 60% of it.',
    )
  })

  it('names the top three together when no one category dominates', () => {
    const shares = spendingShares(spentIn({ A: 30, B: 25, C: 20, D: 15, E: 10 }))
    expect(sharesInsight(shares)).toBe('A, B and C took 75% of it.')
    expect(sharesInsight(spendingShares(spentIn({ A: 40, B: 35 }, 2500)))).toBe(
      'A and B took 75% of it.',
    )
  })

  it('names a lone category, and says when nothing is sorted', () => {
    expect(sharesInsight(spendingShares(spentIn({ A: 10 }, 5000)))).toBe('A took 17% of it.')
    expect(sharesInsight(spendingShares(spentIn({}, 5000)))).toBe(
      'None of it is sorted into a category yet.',
    )
  })
})

describe('the Where it went card', () => {
  const card = () => screen.findByRole('button', { name: /Where it went/ })

  it('shows each part with its share and amount, under the line on what it says', async () => {
    serveSpending(undefined, {
      get_budget: () => spentIn({ Groceries: 240, Fun: 60 }),
    })
    renderSpending()
    const inside = within(await card())
    expect(inside.getByText('Groceries took 80% of it.')).toBeInTheDocument()
    expect(inside.getByText('80%')).toBeInTheDocument()
    expect(inside.getByText('Fun')).toBeInTheDocument()
    expect(inside.getByText('$60')).toBeInTheDocument()
  })

  it('opens what was spent, category by category', async () => {
    serveSpending(undefined, { get_budget: () => spentIn({ Groceries: 240 }) })
    renderSpending()
    ;(await card()).click()
    const sheet = await screen.findByRole('dialog', { name: 'Spent this month' })
    expect(within(sheet).getByRole('link', { name: /Groceries/ })).toBeInTheDocument()
  })

  it('names a past period in its sheet, with no comparison with this one', async () => {
    serveSpending(undefined, {
      get_budget: () => {
        const budget = spentIn({ Groceries: 240 })
        return { ...budget, period: { ...budget.period, offset: -1 } }
      },
    })
    renderSpending('/spending?period=-1')
    ;(await card()).click()
    const sheet = await screen.findByRole('dialog', { name: /^Spent in / })
    expect(within(sheet).queryByText(/Day \d+ of/)).not.toBeInTheDocument()
    expect(within(sheet).queryByRole('link', { name: /transactions/ })).not.toBeInTheDocument()
  })

  it('stays off the overview until something has gone out', async () => {
    serveSpending(undefined, { get_budget: () => spentIn({ Groceries: 0 }) })
    renderSpending()
    await screen.findByRole('heading', { level: 1, name: 'Spending' })
    expect(screen.queryByRole('button', { name: /Where it went/ })).not.toBeInTheDocument()
  })
})
