// The drill-down behind when each card is paid off: each card's interest adds up
// to the plan's, the months are explained in words, and each card is listed
// in the order it is paid off.

import { describe, expect, it } from 'vitest'
import { mathSentence } from '../drill'
import { formatMoney } from '../money'
import { moneyPlan } from '../../test/moneyPlan'
import { cardTimelineDrill } from './cardTimeline'

const money = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' })

describe('cardTimelineDrill', () => {
  const option = moneyPlan().options[1]!
  const drill = cardTimelineDrill(option, {
    plan: 'Split with savings',
    about: 'Every spare dollar goes to cards.',
    debtFree: 'Cards paid off Aug 2027',
    paidOff: (debt) => `Paid off ${debt.paidOffDate}`,
  })

  it('answers with when every card is paid off, under the plan', () => {
    expect(drill.figure).toEqual({ text: 'Cards paid off Aug 2027' })
    expect(drill.subtitle).toBe('Split with savings')
  })

  it("adds each card's interest up to the plan's", () => {
    const [first, second] = option.outlook.debts
    expect(mathSentence(drill.math, money)).toBe(
      `Interest under Split with savings ${money(option.outlook.totalInterestCents)} = ` +
        `${first!.name} interest ${money(first!.interestCents)} plus ` +
        `${second!.name} interest ${money(second!.interestCents)}`,
    )
  })

  it('says how the months are counted, then what the plan does', () => {
    expect(drill.math.note).toMatch(/^Each month, every card is charged its APR/)
    expect(drill.math.note).toMatch(/Every spare dollar goes to cards\.$/)
  })

  it('lists each card with when it is paid off', () => {
    expect(drill.items!.rows.map((row) => row.detail)).toEqual(
      option.outlook.debts.map((debt) => `Paid off ${debt.paidOffDate}`),
    )
  })
})
