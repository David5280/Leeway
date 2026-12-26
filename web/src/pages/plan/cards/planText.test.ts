// The money plan's words: each plan's plain name and what it does, when the
// cards are paid off, what each plan costs and saves, whether paying in full
// fits this paycheck, the bars that compare plans, cards and balances, and
// what this paycheck sends.

import { describe, expect, it } from 'vitest'
import { formatCents, formatWholeCents } from '../../../../../server/src/lib/money'
import { moneyPlan, planOption } from '../../../test/moneyPlan'
import {
  debtFreeWords,
  fullPayNote,
  fullPayShort,
  balanceShares,
  interestWords,
  paidOffWords,
  paycheckWords,
  payoffShares,
  planWords,
  shareWords,
  timeShares,
  type PlanOption,
} from './planText'

const money = (cents: number) => formatWholeCents(cents)
/** To the cent, as for an amount owed or paid. */
const exact = (cents: number) => formatCents(cents)

describe('planWords', () => {
  const choice = { starterCushionCents: 100_000, cushionSharePercent: 50 }

  it('names each plan in plain words, saying what it does', () => {
    expect(planWords('statement', choice, money)).toEqual({
      label: 'Pay statements in full',
      about: 'Each paycheck pays the card bills first.',
    })
    expect(planWords('minimums', choice, money)).toEqual({
      label: 'Minimum payments',
      about: 'Only what each card requires.',
    })
  })

  it("says the split with the owner's own safety fund and share", () => {
    expect(planWords('split', choice, money)).toEqual({
      label: 'Split with savings',
      about: 'Until your $1,000 safety fund is full, 50% of spare money goes to it.',
    })
    const none = planWords('split', { ...choice, starterCushionCents: 0 }, money)
    expect(none.about).toBe('Every spare dollar goes to the cards.')
  })
})

describe('debtFreeWords', () => {
  it('names the month the cards are paid off, or says there is nothing to pay or no end', () => {
    expect(debtFreeWords(planOption('split'), 'en-US')).toBe('Debt free Aug 2027')
    const clear = planOption('split')
    clear.outlook = { ...clear.outlook, months: 0, debtFreeDate: '2026-12-03' }
    expect(debtFreeWords(clear, 'en-US')).toBe('Paid off today')
    clear.outlook = { ...clear.outlook, debts: [] }
    expect(debtFreeWords(clear, 'en-US')).toBe('No card debt')
    const never = planOption('minimums')
    never.outlook = { ...never.outlook, months: null, debtFreeDate: null }
    expect(debtFreeWords(never, 'en-US')).toBe('Not debt free in 50 years')
  })
})

describe('interestWords', () => {
  it('says what a plan costs and saves against minimum payments', () => {
    expect(interestWords(planOption('split'), money)).toBe(
      '$310 interest in all, $1,200 less than minimum payments',
    )
    const even = planOption('split')
    even.outlook = { ...even.outlook, interestSavedCents: 0 }
    expect(interestWords(even, money)).toBe('$310 interest in all')
    // Minimum payments is what the others are measured against.
    expect(interestWords(planOption('minimums'), money)).toBe('$310 interest in all')
  })
})

describe('paying in full', () => {
  const plan = moneyPlan()
  const [minimums, statement, withSavings] = plan.options as [PlanOption, PlanOption, PlanOption]

  it('is short when this paycheck leaves some of the statements unpaid', () => {
    expect(fullPayShort(statement)).toBe(true)
    expect(fullPayShort({ ...statement, statementsLeftCents: 0 })).toBe(false)
    // Only paying in full promises the statements.
    expect(fullPayShort(minimums)).toBe(false)
    expect(fullPayShort(withSavings)).toBe(false)
  })

  it('says how far short, and what that means', () => {
    expect(fullPayNote(statement, exact)).toBe(
      'This paycheck leaves $818 of your statements unpaid. That part is charged interest until you pay it.',
    )
  })
})

describe('timeShares', () => {
  it('sets each plan against the slowest, with one that never ends filling its bar', () => {
    const shares = timeShares(moneyPlan().options)
    expect(shares.get('minimums')).toBe(1)
    expect(shares.get('statement')).toBe(6 / 48)
    expect(shares.get('split')).toBe(8 / 48)
    const never = planOption('minimums')
    never.outlook = { ...never.outlook, months: null }
    const against = timeShares([never, planOption('split')])
    expect(against.get('minimums')).toBe(1)
    expect(against.get('split')).toBe(1)
  })

  it('draws empty bars when there is no card debt to pay down', () => {
    const none = planOption('split')
    none.outlook = { ...none.outlook, months: 0 }
    expect(timeShares([none]).get('split')).toBe(0)
  })
})

describe('shareWords', () => {
  it('says how what is free is shared while the safety fund fills', () => {
    expect(shareWords(50)).toBe('50% to your safety fund, 50% to cards')
    expect(shareWords(0)).toBe('0% to your safety fund, 100% to cards')
  })
})

describe('paidOffWords', () => {
  it('names the month a card is paid off, or that it never is', () => {
    const [acme] = planOption('split').outlook.debts
    expect(paidOffWords(acme!, 'en-US')).toBe('May 2027')
    expect(paidOffWords({ ...acme!, months: null, paidOffDate: null }, 'en-US')).toBe(
      'Not in 50 years',
    )
  })
})

describe('payoffShares', () => {
  it('sets each card against the one that takes longest, a card never paid off filling its bar', () => {
    const option = planOption('split')
    expect(payoffShares(option)).toEqual(
      new Map([
        ['card-acme', 5 / 8],
        ['card-beta', 1],
      ]),
    )
    const [acme, beta] = option.outlook.debts
    option.outlook = { ...option.outlook, debts: [acme!, { ...beta!, months: null }] }
    expect(payoffShares(option).get('card-beta')).toBe(1)
    expect(payoffShares(option).get('card-acme')).toBe(1)
  })
})

describe('balanceShares', () => {
  it("draws each card's balance against what all the cards owe", () => {
    const shares = balanceShares([
      { id: 'a', balanceCents: 75_000 },
      { id: 'b', balanceCents: 25_000 },
    ])
    expect(shares.get('a')).toBe(0.75)
    expect(shares.get('b')).toBe(0.25)
    expect(balanceShares([{ id: 'a', balanceCents: 0 }]).get('a')).toBe(0)
  })
})

describe('paycheckWords', () => {
  it('says what this paycheck sends to cards, and to the safety fund when anything', () => {
    expect(paycheckWords(planOption('split'), money)).toBe(
      'This paycheck sends $591 to cards and $591 to your safety fund.',
    )
    expect(paycheckWords(planOption('statement', { toCushionCents: 0 }), money)).toBe(
      'This paycheck sends $591 to cards.',
    )
  })
})
