// The money plan's words: when the cards are clear, what each plan costs,
// whether paying in full fits this paycheck, the bars that compare them, and
// the lead's line on what a plan saves against Minimums only.

import { describe, expect, it } from 'vitest'
import { formatWholeCents } from '../../../../../server/src/lib/money'
import { moneyPlan, planOption } from '../../../test/moneyPlan'
import {
  debtFreeWords,
  fullPayNote,
  fullPayShort,
  leadWords,
  outlookWords,
  shareWords,
  timeShares,
  type PlanOption,
} from './planText'

const money = (cents: number) => formatWholeCents(cents)

describe('debtFreeWords', () => {
  it('names the month the cards are clear, or says there is nothing to clear or no end', () => {
    expect(debtFreeWords(planOption('fastest'), 'en-US')).toBe('Aug 2027')
    const clear = planOption('fastest')
    clear.outlook = { ...clear.outlook, months: 0, debtFreeDate: '2026-12-03' }
    expect(debtFreeWords(clear, 'en-US')).toBe('No card debt')
    const never = planOption('minimums')
    never.outlook = { ...never.outlook, months: null, debtFreeDate: null }
    expect(debtFreeWords(never, 'en-US')).toBe('Not in 50 years')
  })
})

describe('outlookWords', () => {
  it('says how long the plan takes and the interest it costs', () => {
    expect(outlookWords(planOption('fastest'), money)).toBe('8 months, $310 interest')
    const long = planOption('minimums')
    long.outlook = { ...long.outlook, months: 16 }
    expect(outlookWords(long, money)).toBe('1 year 4 months, $310 interest')
  })
})

describe('paying in full', () => {
  const plan = moneyPlan()
  const [minimums, statement, fastest] = plan.options as [PlanOption, PlanOption, PlanOption]

  it('is short when this paycheck sends the cards less than the statements', () => {
    expect(fullPayShort(plan, statement)).toBe(true)
    expect(fullPayShort(plan, { ...statement, toCardsCents: 200_000 })).toBe(false)
    // Only paying in full promises the statements.
    expect(fullPayShort(plan, minimums)).toBe(false)
    expect(fullPayShort(plan, fastest)).toBe(false)
  })

  it('says how far short, and what that means', () => {
    expect(fullPayNote(plan, statement, money)).toBe(
      'Your statements come to $2,000, and this paycheck can put $1,182 toward them. The rest would carry interest.',
    )
  })
})

describe('timeShares', () => {
  it('sets each plan against the slowest, with one that never ends filling its bar', () => {
    const shares = timeShares(moneyPlan().options)
    expect(shares.get('minimums')).toBe(1)
    expect(shares.get('statement')).toBe(6 / 48)
    expect(shares.get('fastest')).toBe(8 / 48)
    const never = planOption('minimums')
    never.outlook = { ...never.outlook, months: null }
    const against = timeShares([never, planOption('fastest')])
    expect(against.get('minimums')).toBe(1)
    expect(against.get('fastest')).toBe(1)
  })

  it('draws empty bars when there is no card debt to pay down', () => {
    const none = planOption('fastest')
    none.outlook = { ...none.outlook, months: 0 }
    expect(timeShares([none]).get('fastest')).toBe(0)
  })
})

describe('shareWords', () => {
  it('says how what is free is shared while the safety fund fills', () => {
    expect(shareWords(50)).toBe('50% to your safety fund, 50% to cards')
    expect(shareWords(0)).toBe('0% to your safety fund, 100% to cards')
  })
})

describe('leadWords', () => {
  it('says what the plan saves against Minimums only, or that it saves nothing', () => {
    const plan = moneyPlan()
    const fastest = plan.options[2]!
    expect(leadWords(plan, fastest, money)).toBe(
      '8 months, $310 interest. That is $1,200 less interest than Minimums only.',
    )
    const even = { ...fastest, outlook: { ...fastest.outlook, interestSavedCents: 0 } }
    expect(leadWords(plan, even, money)).toBe(
      '8 months, $310 interest, the same interest as Minimums only.',
    )
  })

  it('with Minimums only chosen, names the plan that would save the most, if any would', () => {
    const plan = moneyPlan()
    expect(leadWords(plan, plan.options[0]!, money)).toBe(
      '4 years, $1,510 interest. All in on cards would save $1,260 of that interest.',
    )
    for (const option of plan.options) {
      option.outlook = { ...option.outlook, interestSavedCents: 0 }
    }
    expect(leadWords(plan, plan.options[0]!, money)).toBe('4 years, $1,510 interest.')
  })
})
