import { describe, expect, it } from 'vitest'
import type { PaidOverTime } from '../../../server/src/domain/horizon/payOverTime'
import { renderSignedIn } from '../test/fake'
import { PayOverTimeWords } from './PayOverTimeWords'

/** $600 over 12 months, with the debt gone in this many months without it and with it. */
function said(debtGoneIn: PaidOverTime['debtGoneIn'], addedInterestCents = 0) {
  const paid = { ...{ monthlyCents: 5_000, months: 12 }, debtGoneIn, addedInterestCents }
  const { container } = renderSignedIn(<PayOverTimeWords paid={paid} today="2026-12-10" />)
  return container.textContent
}

describe('a purchase on a payment plan, in words', () => {
  const terms = 'It is only worth it at 0%, with every payment on time.'

  it('says each payment, when the debt is then gone, and the interest that adds', () => {
    expect(said({ without: 9, with: 10 }, 4_100)).toBe(
      `At 0% for 12 months it is $50 a month, and your debt is paid off in Oct 2027, not Sep 2027, with $41 more interest. ${terms}`,
    )
  })

  it('says when the date holds, with no word of interest that is only rounding', () => {
    expect(said({ without: 9, with: 9 }, 40)).toBe(
      `At 0% for 12 months it is $50 a month, and your debt is still paid off in Sep 2027. ${terms}`,
    )
  })

  it('warns when the debt would then never be paid off', () => {
    expect(said({ without: 40, with: null })).toContain(
      'and your debt is then never paid off at this pace.',
    )
  })

  it('keeps to the payment with no debt, or one that never ends as it is', () => {
    const alone = `At 0% for 12 months it is $50 a month. ${terms}`
    expect(said({ without: 0, with: 0 })).toBe(alone)
    expect(said({ without: null, with: null })).toBe(alone)
  })
})
