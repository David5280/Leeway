import { cleanup, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import { renderSignedIn } from '../../test/fake'
import { AS_PLANNED, outcomeOf, type Horizon } from '../outcome'
import { GoalsAhead } from './GoalsAhead'
import { usualBy, usualOwed } from './pace'
import { moneyScale } from './scale'
import { UsualPace } from './UsualPace'

/** The example at a pace that leaves this much a month, where its plan has $1,100. */
function paced(monthlyCents: number | null, debts?: []): Horizon {
  const { ahead, ...rest } = exampleHorizon()
  const facts = debts ? { ...ahead!.facts, debts } : ahead!.facts
  const usual = monthlyCents === null ? null : usualLeaving(monthlyCents)
  return { ...rest, ahead: { ...ahead!, facts, usual } }
}

function said(horizon: Horizon): string | null {
  const outcome = outcomeOf(horizon, AS_PLANNED)
  const { container } = renderSignedIn(<UsualPace horizon={horizon} outcome={outcome} />)
  return container.textContent.replace(/ See w[^.]+$/, '')
}

/** The dashed line's name as drawn at a width: where it stands, and which way it reads from there. */
function nameDrawn(horizon: Horizon, width: number) {
  const outcome = outcomeOf(horizon, AS_PLANNED)
  const scale = moneyScale(340_000, outcome.owedCents, false)
  renderSignedIn(
    <svg>
      <GoalsAhead {...{ horizon, outcome, scale, width, month: null, onOrder: vi.fn() }} />
    </svg>,
  )
  const name = screen.queryByText('Usual pace')
  return name && [Number(name.getAttribute('x')), name.getAttribute('text-anchor')]
}

const owedAt = (horizon: Horizon) => usualOwed(outcomeOf(horizon, AS_PLANNED).ahead!)

describe('usualBy', () => {
  const by = (monthlyCents: number | null) => usualBy(outcomeOf(paced(monthlyCents), AS_PLANNED))

  it('gives what the usual pace adds by retirement when it is another figure than the plan’s', () => {
    const plan = outcomeOf(paced(null), AS_PLANNED).addedBand!
    expect(by(50_000)!.mid).toBeLessThan(plan.mid / 2)
    expect(by(200_000)!.mid).toBeGreaterThan(plan.mid)
  })

  it('says nothing when it is about the same, or there is nothing to put by', () => {
    expect(by(108_000)).toBeNull()
    expect(by(-20_000)).toBeNull()
    expect(by(null)).toBeNull()
  })
})

describe('UsualPace', () => {
  it('says when the debt is really gone at the usual pace, and what the wait costs', () => {
    expect(said(paced(60_000))).toMatch(
      /^These dates count on your budgets\. The way you usually spend, your debt is paid off in \w+ 2027, for \$\d+ more interest\.$/,
    )
    expect(said(paced(60_000))).not.toContain('month less')
    expect(owedAt(paced(60_000))!.length).toBeGreaterThan(6)
  })

  it('says how rough the date is when a little spending moves it far', () => {
    expect(said(paced(25_000))).toMatch(
      /interest\. Spending \$100 a month less makes it \w+ \d{4}, and \$100 more makes it \w+ \d{4}\.$/,
    )
    expect(said(paced(9_000))).toMatch(/and \$100 more makes it never\.$/)
  })

  it('draws it where it ends, or to the edge while it still owes', () => {
    const [endsAt, reads] = nameDrawn(paced(60_000), 700)!
    expect(reads).toBe('start')
    expect(endsAt).toBeLessThan(700)
    cleanup()
    expect(nameDrawn(paced(12_000), 700)).toEqual([700, 'end'])
    cleanup()
    expect(nameDrawn(paced(110_000), 700)).toBeNull()
  })

  it('gives credit for spending less than the budgets', () => {
    expect(said(paced(200_000))).toMatch(
      /^The way you usually spend, your debt is paid off sooner, in \w+ 2026\.$/,
    )
  })

  it.each([
    ['later, to what would bring it closer', 60_000, undefined, '/plan/cards#closer'],
    ['sooner, to where a usual month goes', 200_000, undefined, '/plan#usual-month'],
    ['later and it is a goal, to the month too', 60_000, [], '/plan#usual-month'],
  ] as const)('leads, when it is %s', (_when, monthlyCents, debts, href) => {
    said(paced(monthlyCents, debts && []))
    expect(screen.getByRole('link')).toHaveAttribute('href', href)
  })

  it('says so when a usual month leaves nothing for any of it', () => {
    expect(said(paced(-30_000))).toBe(
      'These dates count on your budgets. The way you usually spend, a month costs $300 more than it brings in.',
    )
    expect(said(paced(0))).toMatch(/a month leaves nothing for them\.$/)
    expect(owedAt(paced(-30_000))).toBeNull()
  })

  it('looks at the next goal once nothing is owed', () => {
    expect(said(paced(60_000, []))).toMatch(
      /^These dates count on your budgets\. The way you usually spend, Lake trip is done in \w+ 2026\.$/,
    )
    expect(owedAt(paced(60_000, []))).toBeNull()
  })

  it('says nothing when both end in the same month, all is done, or no usual month is known', () => {
    expect(said(paced(110_000))).toBe('')
    expect(said(paced(null))).toBe('')
    const horizon = paced(60_000, [])
    const done = {
      ...horizon,
      ahead: { ...horizon.ahead!, facts: { ...horizon.ahead!.facts, goals: [] } },
    }
    expect(said(done)).toBe('')
  })
})
