// The drill-down behind when each card is clear: each card's interest adds up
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
    plan: 'Cards and a safety fund',
    about: 'Every spare dollar goes to cards.',
    debtFree: 'Aug 2027',
    clear: (debt) => `Clear ${debt.paidOffDate}`,
  })

  it('answers with when every card is clear, under the plan', () => {
    expect(drill.figure).toEqual({ text: 'Aug 2027' })
    expect(drill.subtitle).toBe('Cards and a safety fund')
  })

  it("adds each card's interest up to the plan's", () => {
    const [first, second] = option.outlook.debts
    expect(mathSentence(drill.math, money)).toBe(
      `Interest under Cards and a safety fund ${money(option.outlook.totalInterestCents)} = ` +
        `${first!.name} interest ${money(first!.interestCents)} plus ` +
        `${second!.name} interest ${money(second!.interestCents)}`,
    )
  })

  it('says how the months are counted, then what the plan does', () => {
    expect(drill.math.note).toMatch(/^Each month, every card is charged its APR/)
    expect(drill.math.note).toMatch(/Every spare dollar goes to cards\.$/)
  })

  it('lists each card with when it is clear', () => {
    expect(drill.items!.rows.map((row) => row.detail)).toEqual(
      option.outlook.debts.map((debt) => `Clear ${debt.paidOffDate}`),
    )
  })
})
