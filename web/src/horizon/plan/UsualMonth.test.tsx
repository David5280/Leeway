import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import { renderSignedIn } from '../../test/fake'
import type { UsualMonthData } from './monthSteps'
import { UsualMonth } from './UsualMonth'

function show(month: UsualMonthData, route = '/horizon/plan') {
  const { today, ahead } = exampleHorizon()
  const { facts, choice } = ahead!
  const budgets = { choice, facts: { ...facts, monthlyCents: 110_000 } }
  renderSignedIn(<UsualMonth {...{ today, month }} ahead={budgets} />, { route })
  return screen.getByRole('region', { name: 'Where a usual month goes' })
}

describe('UsualMonth', () => {
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  afterEach(() => scroll.mockClear())

  it('says what is left beside what the budgets would leave, and lists where the rest went', () => {
    const month = show(usualLeaving(80_000, { sentAwayCents: 27_000, yearlyCents: 9_000 }))
    expect(month).toHaveTextContent('About $800 is left for your debt and goals.')
    expect(month).toHaveTextContent('Your budgets would leave $1,100. The difference:')
    const [gap, stairs] = within(month).getAllByRole('list')
    const reasons = within(gap!).getAllByRole('listitem')
    expect(reasons.map((reason) => reason.textContent)).toEqual([
      'Moved to other accounts−$270',
      'Yearly costs with nothing saved−$90',
      'Bills and spending under your budgets+$60',
    ])
    expect(month).toHaveTextContent(
      /Saving \$90 a month for the yearly costs, .* in your plan\. Your debt is then paid off in \w+ \d{4}\./,
    )
    const steps = within(stairs!).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      'Pay$5,800',
      'Bills$1,500',
      'Everyday spending$3,140',
      'Moved to other accounts$270Sent from checking to an account that isn’t in Leeway.',
      'Yearly costs$90A month’s share of what comes once a year, like the holidays.',
      'Left$800',
    ])
    expect(scroll).not.toHaveBeenCalled()
  })

  it('gives no payoff date the budgets could not reach with the yearly costs in them', () => {
    const month = show(usualLeaving(-20_000, { yearlyCents: 110_000 }))
    expect(month).toHaveTextContent('Saving $1,100 a month for the yearly costs')
    expect(month).not.toHaveTextContent('is then paid off')
  })

  it('is plain when a month costs more than it brings in', () => {
    const month = show(usualLeaving(-20_000))
    expect(month).toHaveTextContent('It costs $200 more than it brings in, so nothing is left')
    expect(within(month).getAllByRole('listitem').at(-1)).toHaveTextContent('Short$200')
  })

  it('says so when the budgets would leave about the same', () => {
    const month = show(usualLeaving(109_000, { yearlyCents: 9_000 }))
    expect(month).toHaveTextContent('Your budgets would leave $1,100, about the same.')
    expect(within(month).getAllByRole('list')).toHaveLength(1)
    expect(month).not.toHaveTextContent('for the yearly costs')
  })

  it('comes into view for a link that points at it', () => {
    show(usualLeaving(80_000), '/horizon/plan#usual-month')
    expect(scroll).toHaveBeenCalledOnce()
  })
})
