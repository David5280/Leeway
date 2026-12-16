// The words of This paycheck: which moment of the pay period it is, the
// line under the figure at each one, the pace, and each job's state.

import { describe, expect, it } from 'vitest'
import { money as formatMoney } from '../../../lib/money'
import {
  captionWords,
  fillPercent,
  isOverspent,
  jobState,
  momentOf,
  paceGapCents,
  paceWords,
  toSendCents,
  type CaptionFacts,
  type PaycheckJob,
} from './thisPaycheckText'

/** Amounts as plain dollars, cents only when there are some. */
const money = (cents: number) => `$${(cents / 100).toLocaleString('en-US')}`
/** To the cent, as for an amount owed or paid. */
const exact = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' }, true)
const text = { money, exact }

const job = (kind: PaycheckJob['kind'], cents: number, doneCents = 0): PaycheckJob => ({
  kind,
  cents,
  doneCents,
})

/** A two-week pay period from Nov 13 to payday on Nov 27, with $500 to spend. */
const PERIOD = { start: '2026-11-13', nextPayday: '2026-11-27' }
const JOBS = [job('bills', 120_000, 20_000), job('debt', 10_000), job('spending', 50_000, 10_000)]

const facts = (more: Partial<CaptionFacts>): CaptionFacts => ({
  moment: 'middle',
  jobs: JOBS,
  perDayCents: 4_000,
  daysLeft: 10,
  period: PERIOD,
  today: '2026-11-17',
  payday: 'Fri, Nov 27',
  ...more,
})

describe('momentOf', () => {
  it('reads payday first, then the eve, the last few days, and the middle', () => {
    expect(momentOf(true, 1)).toBe('payday')
    expect(momentOf(false, 1)).toBe('eve')
    expect(momentOf(false, 2)).toBe('lastDays')
    expect(momentOf(false, 3)).toBe('lastDays')
    expect(momentOf(false, 4)).toBe('middle')
  })
})

describe('the pace', () => {
  it('compares spending with an even pace, today counted as gone', () => {
    // 5 of 14 days gone: $178.57 of the $500 would be on pace.
    expect(paceGapCents(job('spending', 50_000, 10_000), PERIOD, '2026-11-17')).toBe(7_857)
    expect(paceGapCents(undefined, PERIOD, '2026-11-17')).toBeNull()
    // Past payday the whole amount counts as gone.
    expect(paceGapCents(job('spending', 50_000, 50_000), PERIOD, '2026-12-01')).toBe(0)
  })

  it('reads a small gap as on plan, else how far under or over', () => {
    expect(paceWords(2_500, 50_000, money)).toBe("You're right on plan.")
    expect(paceWords(-2_500, 50_000, money)).toBe("You're right on plan.")
    expect(paceWords(7_857, 50_000, money)).toBe("That's $78.57 less than planned by now.")
    expect(paceWords(-9_000, 50_000, money)).toBe("That's $90 more than planned by now.")
  })
})

describe('captionWords', () => {
  it('on payday asks for what is still to send, then gives the daily amount', () => {
    expect(toSendCents(JOBS)).toBe(110_000)
    expect(captionWords(facts({ moment: 'payday' }), money)).toBe(
      "Payday! Send $1,100 to bills, cards and saving first. Then it's $40 a day for 10 days.",
    )
    const handled = [job('bills', 120_000, 120_000), job('spending', 50_000)]
    expect(captionWords(facts({ moment: 'payday', jobs: handled }), money)).toBe(
      "Payday! Bills, cards and saving are handled, so it's $40 a day for 10 days.",
    )
  })

  it('mid period gives the daily amount and the pace, or the amount alone with nothing to spend', () => {
    expect(captionWords(facts({}), money)).toBe(
      "$40 a day for 10 days. That's $78.57 less than planned by now.",
    )
    expect(captionWords(facts({ jobs: [job('bills', 120_000)] }), money)).toBe(
      '$40 a day for 10 days.',
    )
  })

  it('counts down the last days, and on the eve says what is left becomes the leftover', () => {
    expect(captionWords(facts({ moment: 'lastDays', daysLeft: 2 }), money)).toBe(
      '2 days to payday, $40 a day.',
    )
    expect(captionWords(facts({ moment: 'eve', daysLeft: 1 }), money)).toBe(
      "Payday is Fri, Nov 27. What's left becomes your leftover, with ideas for it.",
    )
    expect(captionWords(facts({ moment: 'middle', daysLeft: 1, jobs: [] }), money)).toBe(
      '$40 a day for 1 day.',
    )
  })
})

describe('jobState', () => {
  it('tells spending as spent, and a step as paid or saved, part done, or to send', () => {
    expect(jobState(job('spending', 50_000, 12_000), text)).toBe('$120 spent')
    expect(jobState(job('bills', 120_000, 120_000), text)).toBe('paid')
    expect(jobState(job('debt', 10_000, 12_000), text)).toBe('paid')
    expect(jobState(job('saving', 8_000, 8_000), text)).toBe('saved')
    expect(jobState(job('bills', 120_000, 6_000), text)).toBe('$60.00 paid')
    expect(jobState(job('saving', 8_000, 3_000), text)).toBe('$30 saved')
    expect(jobState(job('debt', 10_000), text)).toBe('to send')
  })

  it('fills a segment as far as it is done, never past full, and marks only overspending', () => {
    expect(fillPercent(job('bills', 120_000, 30_000))).toBe(25)
    expect(fillPercent(job('spending', 50_000, 60_000))).toBe(100)
    expect(isOverspent(job('spending', 50_000, 60_000))).toBe(true)
    expect(isOverspent(job('spending', 50_000, 50_000))).toBe(false)
    expect(isOverspent(job('debt', 10_000, 15_000))).toBe(false)
  })
})
