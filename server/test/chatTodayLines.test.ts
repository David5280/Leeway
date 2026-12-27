// The snapshot's lines about today's cash and what each card gets of it
// (chat/todayLines.ts), from made-up cards. Pure.

import { describe, expect, it } from 'vitest'
import { cashLine, STATEMENT_STAKES, todayLines, type TodayParts } from '../src/chat/todayLines.js'
import type { Move } from '../src/domain/horizon/move.js'
import type { SplitDebt } from '../src/domain/playbook/split.js'
import { CARD, STORE_CARD } from './fixtures/split.js'

const format = {
  money: (cents: number) => `$${(cents / 100).toLocaleString('en-US')}`,
  locale: 'en-US',
}

const FREE: SplitDebt = { ...STORE_CARD, paydownCents: 0, startsCharging: true }

const pays = (debt: SplitDebt, amountCents: number, reason: string): Move => ({
  ...{ kind: 'pay_debt', name: debt.name, accountId: debt.accountId, billId: null, goalId: null },
  ...{ amountCents, mustCents: 0, extraCents: 0, dueDate: debt.dueDate, late: false },
  ...{ reason, keepsFree: false, yearlyCents: 0 },
})

const NOW: TodayParts['now'] = {
  moves: [],
  keptCents: 90_000,
  funLeftCents: 30_000,
  unplannedCents: 0,
  shortCents: 0,
  cashKnown: true,
  cashCents: 210_000,
}

/** Cash today and the debts given, with anything a test changes. */
function parts(
  debts: SplitDebt[],
  now: Partial<TodayParts['now']> = {},
  ahead: Partial<NonNullable<TodayParts['paychecks']>> = {},
): TodayParts {
  return {
    now: { ...NOW, ...now },
    payday: { nextPayday: '2026-11-27' },
    paychecks: { finishes: [], minimums: [], ...ahead },
    ahead: { facts: { debts } },
  } as unknown as TodayParts
}

describe('the cash that pays for today', () => {
  it('counts all of checking, and says where it goes', () => {
    const moves = [pays(FREE, 80_000, ''), pays(CARD, 10_000, '')]
    expect(cashLine(parts([], { moves }), format)).toBe(
      "Today's plan uses all $2,100 in checking, not only the last paycheck: $900 stays for bills, essentials and new card charges until Nov 27, $900 goes to cards and loans, $300 is for fun.",
    )
  })

  it('says when it falls short, and nothing when checking is not known', () => {
    expect(cashLine(parts([], { shortCents: 4_000 }), format)).toContain(
      'it is $40 short of what is due and needed before Nov 27.',
    )
    expect(cashLine(parts([], { cashKnown: false }), format)).toBeNull()
  })
})

describe('each card and loan', () => {
  const lines = (...given: Parameters<typeof parts>) => todayLines(parts(...given), format).slice(2)

  it('is named, with what it owes, what it gets and why', () => {
    const moves = [pays(CARD, 10_000, 'Your highest rate.')]
    const loan = { ...CARD, accountId: 'loan', name: 'Family loan', aprBps: null, dueDate: null }
    expect(lines([CARD, { ...loan, minimumCents: 0 }], { moves })).toEqual([
      '- Acme Card: 24.99%, $2,000 owed, minimum $50 due Nov 20; gets $100 now. Your highest rate.',
      '- Family loan: rate not known, $2,000 owed; gets nothing now.',
    ])
  })

  it('says what leaving a statement unpaid really costs, once', () => {
    const moves = [pays(FREE, 80_000, 'Pays off the statement, so it costs no interest.')]
    const second = { ...FREE, accountId: 'card-c', name: 'Third Card', laterCents: 45_000 }
    expect(lines([FREE, second], { moves })).toEqual([
      '- Store Card: 29.99%, $800 of its statement due Dec 2, free of interest until then, minimum $30; gets $800 now. Pays off the statement, so it costs no interest.',
      '- Third Card: 29.99%, $800 of its statement due Dec 2, free of interest until then, minimum $30, $450 more on a 0% payment plan, not due yet; gets nothing now.',
      STATEMENT_STAKES,
    ])
  })

  it('names the paycheck that brings the rest of a minimum, or cannot', () => {
    const left = {
      ...{ accountId: CARD.accountId, name: CARD.name, leftCents: 2_000 },
      ...{ dueDate: '2026-11-30', payday: '2026-11-27' },
    }
    const said = (covered: boolean) => lines([CARD], {}, { minimums: [{ ...left, covered }] })[0]
    expect(said(true)).toContain(
      'Its minimum still needs $20 by Nov 30, which the Nov 27 paycheck covers.',
    )
    expect(said(false)).toContain('which the Nov 27 paycheck cannot cover.')
  })

  it('names the paycheck that finishes a statement in time', () => {
    const finish = {
      ...{ accountId: FREE.accountId, name: FREE.name, leftCents: 30_000 },
      ...{ dueDate: '2026-12-02', payday: '2026-11-27' },
    }
    expect(lines([FREE], {}, { finishes: [finish] })[0]).toContain(
      'The Nov 27 paycheck can pay the last $300 by Dec 2, at no interest.',
    )
  })

  it('is still named once nothing is due on it, so a question about it is understood', () => {
    const paid = { ...CARD, paydownCents: 0, statementCents: 0, minimumCents: 0 }
    expect(lines([paid, { ...paid, name: 'Third Card' }])).toEqual([
      '- Nothing due now: Acme Card, Third Card.',
    ])
  })

  it('is left out with no debts to read', () => {
    expect(todayLines({ ...parts([], { cashKnown: false }), ahead: null }, format)).toEqual([])
  })
})
