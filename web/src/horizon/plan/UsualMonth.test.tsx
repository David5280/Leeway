import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usualLeaving } from '../../test/horizon'
import { renderSignedIn } from '../../test/fake'
import type { UsualMonthData } from './monthSteps'
import { UsualMonth } from './UsualMonth'

function show(month: UsualMonthData, route = '/horizon/plan') {
  renderSignedIn(<UsualMonth month={month} plannedCents={110_000} />, { route })
  return screen.getByRole('region', { name: 'Where a usual month goes' })
}

describe('UsualMonth', () => {
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  afterEach(() => scroll.mockClear())

  it('says what is left beside what the budgets would leave, and lists where the rest went', () => {
    const month = show(usualLeaving(80_000, { sentAwayCents: 27_000, yearlyCents: 9_000 }))
    expect(month).toHaveTextContent('About $800 is left for your debt and goals.')
    expect(month).toHaveTextContent('Your budgets would leave $1,100.')
    const steps = within(month).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      'Pay$5,800',
      'Bills$1,500',
      'Everyday spending$3,140',
      'Moved to other accounts$270Sent from checking to an account that isn’t in Leeway. Connect it to count it.',
      'Yearly costs$90A month’s share of what comes round once a year.',
      'Left$800',
    ])
    expect(scroll).not.toHaveBeenCalled()
  })

  it('is plain when a month costs more than it brings in', () => {
    const month = show(usualLeaving(-20_000))
    expect(month).toHaveTextContent('It costs $200 more than it brings in, so nothing is left')
    expect(within(month).getAllByRole('listitem').at(-1)).toHaveTextContent('Short$200')
  })

  it('comes into view for a link that points at it', () => {
    show(usualLeaving(80_000), '/horizon/plan#usual-month')
    expect(scroll).toHaveBeenCalledOnce()
  })
})
