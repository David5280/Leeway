// The snapshot's lines about the pace the owner lives at and what moved
// their net worth (chat/aheadLines.ts). Pure.

import { describe, expect, it } from 'vitest'
import { aheadLines, movedLine, usualLine, type AheadParts } from '../src/chat/aheadLines.js'
import { CARDS } from '../src/domain/horizon/ahead.js'
import type { Swing } from '../src/domain/horizon/swing.js'
import type { WorthMoves } from '../src/domain/netWorthMoves.js'

const format = {
  money: (cents: number) => `$${(cents / 100).toLocaleString('en-US')}`,
  locale: 'en-US',
}

type Ahead = NonNullable<AheadParts['horizon']['ahead']>

/** The months ahead: when the cards are gone on the plan, and on what a usual month leaves. */
function parts(
  planMonths: number | null,
  usual: { monthlyCents: number; months?: number | null; swing?: Swing } | null,
  moves: WorthMoves | null = null,
): AheadParts {
  const paid = (months: number | null) => ({
    ...{ doneIn: { [CARDS]: months }, interestCents: 123_400 },
    ...{ owedByMonth: [], savedByMonth: [] },
  })
  const usualPlan = usual?.months === undefined ? null : paid(usual.months)
  const ahead = {
    plan: paid(planMonths),
    usual: usual && {
      ...{ monthlyCents: usual.monthlyCents, plan: usualPlan },
      swing: usual.swing ?? null,
    },
  }
  return { horizon: { today: '2026-11-17', ahead: ahead as unknown as Ahead }, moves }
}

const moves = (fields: Partial<WorthMoves> = {}): WorthMoves => ({
  ...{ since: '2026-10-01', beforeCents: 8_000_000, nowCents: 8_200_000 },
  ...{ marketCents: 600_000, addedCents: 0, cashCents: 50_000 },
  ...{ owedCents: -450_000, otherCents: 0, unseenDeposits: false },
  ...fields,
})

describe('the usual pace', () => {
  it('gives the payoff date they are living toward, beside the one on the plan', () => {
    expect(usualLine(parts(10, { monthlyCents: 50_000, months: 18 }), format)).toBe(
      "As they usually spend, not as budgeted, a month leaves $500, and at that pace the cards are paid off around May 2028 ($1,234 interest): give this date beside the plan's (get_horizon says what makes the gap).",
    )
  })

  it('says how rough that date is when a little spending moves it far', () => {
    const rough = (swing: Swing) =>
      usualLine(parts(10, { monthlyCents: 20_000, months: 18, swing }), format)
    expect(rough({ spendingLess: 12, spendingMore: 40 })).toContain(
      '($1,234 interest), a rough date ($100 a month less spending: November 2027; more: March 2030): give',
    )
    expect(rough({ spendingLess: 12, spendingMore: null })).toContain('more: never)')
  })

  it('says when that pace never clears the cards', () => {
    expect(usualLine(parts(10, { monthlyCents: -12_000 }), format)).toContain(
      'a month runs $120 short, and at that pace the cards are never paid off',
    )
    expect(usualLine(parts(10, { monthlyCents: 100, months: null }), format)).toContain(
      'a month leaves $1, and at that pace the cards are never paid off',
    )
  })

  it('leaves the cards out when none are owed', () => {
    expect(usualLine(parts(0, { monthlyCents: 50_000, months: 0 }), format)).toBe(
      'As they usually spend, not as budgeted, a month leaves $500.',
    )
  })

  it('says nothing with too little to go by', () => {
    expect(usualLine(parts(10, null), format)).toBeNull()
    const nothing = { horizon: { today: '2026-11-17', ahead: null }, moves: null }
    expect(aheadLines(nothing, format)).toEqual([])
  })
})

describe('what moved net worth', () => {
  const line = (one: WorthMoves) => movedLine(parts(null, null, one), format)

  it('tells the market from what the owner did, each part that moved', () => {
    expect(line(moves())).toBe(
      'Net worth since Oct 1: +$2,000, from the market +$6,000, cash +$500, cards and loans -$4,500 (get_worth_moves).',
    )
  })

  it('says when some of it can be deposits', () => {
    expect(line(moves({ unseenDeposits: true }))).toContain(
      'the market +$6,000 (some may be deposits the bank does not show), ',
    )
  })
})
