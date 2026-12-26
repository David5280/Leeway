import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import type { CaseAges, Uncounted } from '../../../server/src/domain/retirement/stopping'
import { WorkAChoice } from './WorkAChoice'

/** The line for these ages, for someone who is 40. */
const said = (
  ages: Partial<CaseAges>,
  uncounted: Uncounted | null = null,
  props: { plannedAge?: number | null; sayUncounted?: boolean } = {},
) => {
  const cases = { low: null, mid: null, high: null, ...ages }
  const { container } = render(
    <MemoryRouter>
      <WorkAChoice
        couldStop={{ needMonthlyCents: 1, uncounted, ages: cases }}
        age={40}
        {...props}
      />
    </MemoryRouter>,
  )
  return container.textContent
}

it('says about when, from the middle case first, and that it is one already', () => {
  expect(said({ mid: 68, high: 63 })).toContain('Work could be a choice at about 68.')
  expect(said({ high: 72 })).toContain('With strong markets, work could be a choice at about 72.')
  expect(said({})).toContain('Your savings wouldn’t make work a choice by 85 yet.')
  expect(said({ mid: 40, high: 40 })).toContain('Work could be a choice already.')
})

it('says how much sooner than the plan, only when it is', () => {
  expect(said({ mid: 66 }, null, { plannedAge: 68 })).toContain('at about 66, 2 years sooner.')
  expect(said({ mid: 66 }, null, { plannedAge: 66 })).not.toContain('sooner')
  // The plan never got there, so there is nothing to measure from.
  expect(said({ mid: 66 }, null, { plannedAge: null })).not.toContain('sooner')
})

it('says what is not counted where nothing else does', () => {
  const uncounted = (what: Uncounted | null) => said({ mid: 68 }, what, { sayUncounted: true })
  expect(uncounted(null)).toContain('68, not counting Social Security.')
  expect(uncounted('payroll')).toContain('Social Security or what your job saves for you.')
  expect(uncounted('pension_benefit')).toContain('Social Security or your pension.')
  expect(said({ mid: 68 }, 'payroll')).not.toContain('Social Security')
})
