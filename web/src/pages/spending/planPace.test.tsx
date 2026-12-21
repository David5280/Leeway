// Spending against the paycheck plan on This month (PlanPace.tsx): the day it
// ran past, the sentence over the chart, and that it takes the flexible
// pace's place while a plan is kept (Landing.tsx).

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { failing } from '../../test/fake'
import { groceries, NO_PACE, renderSpending, serveSpending } from '../../test/spending'
import { passedOn, type PlanSpending } from './PlanPace'

/** A two week plan leaving $600 to spend, with this much spent by the end of each day so far. */
const planOf = (...spent: number[]): PlanSpending => ({
  start: '2026-11-13',
  end: '2026-11-26',
  days: 14,
  plannedCents: 60_000,
  cumulative: spent.map((cents, i) => ({ date: `2026-11-${13 + i}`, cents })),
})

/** A flexible pace following groceries, $90 in by day 2. */
const GROCERIES_PACE = {
  ...NO_PACE,
  categoryIds: [groceries.id],
  budgetCents: 60_000,
  cumulative: [
    { date: '2026-11-01', cents: 3_000 },
    { date: '2026-11-02', cents: 9_000 },
  ],
  projectedCents: 45_000,
}

/** This month's landing card, once the plan's chart is drawn in it. */
async function planCard(plan: PlanSpending) {
  serveSpending([groceries], {
    get_spending_pace: () => GROCERIES_PACE,
    get_plan_spending: () => plan,
  })
  renderSpending()
  await screen.findByRole('img', { name: 'Spending against your paycheck plan' })
  return screen.getByText('Your paycheck plan, day by day').parentElement!
}

describe('passedOn', () => {
  it('is the first day past the plan', () => {
    expect(passedOn(planOf(20_000, 60_000, 60_100, 80_000))).toBe('2026-11-15')
    expect(passedOn(planOf(70_000, 80_000))).toBe('2026-11-13')
  })

  it('is null while some of the plan is left, a refund that brought it back included', () => {
    expect(passedOn(planOf(20_000, 60_000))).toBeNull()
    expect(passedOn(planOf(70_000, 50_000))).toBeNull()
  })

  it('is the later day when spending ran past, came back and ran past again', () => {
    expect(passedOn(planOf(70_000, 50_000, 65_000))).toBe('2026-11-15')
  })
})

describe('spending against the paycheck plan', () => {
  it('says the day it passed the plan and by how much, in place of the flexible pace', async () => {
    const card = await planCard(planOf(20_000, 50_000, 75_000, 90_000))
    expect(card).toHaveTextContent(
      "You went past your plan's $600 on Sun, Nov 15. You're $300 over.",
    )
    expect(within(card).getByRole('img')).toHaveAccessibleDescription(
      '$900 spent by Nov 16 against a $600 plan for Nov 13 to Nov 26.',
    )
    expect(screen.queryByText(/Flexible spending, day by day/)).not.toBeInTheDocument()
  })

  // Five of fourteen days in, a steady pace has spent $214.29.
  it.each([
    [10_000, "$100 spent of your plan's $600, $114 less than a steady pace."],
    [30_000, "$300 spent of your plan's $600, $86 more than a steady pace."],
  ])('compares %i cents so far with a steady pace while some is left', async (cents, words) => {
    expect(await planCard(planOf(cents, cents, cents, cents, cents))).toHaveTextContent(words)
  })

  it.each([
    ['no plan is kept', {}],
    ['the plan cannot be read', { '/api/actions/get_plan_spending': failing('No answer.') }],
  ])('draws the flexible pace while %s', async (_name, routes) => {
    serveSpending([groceries], { get_spending_pace: () => GROCERIES_PACE }, routes)
    renderSpending()
    expect(await screen.findByText('Flexible spending, day by day: Groceries')).toBeInTheDocument()
    expect(screen.queryByText('Your paycheck plan, day by day')).not.toBeInTheDocument()
  })
})
