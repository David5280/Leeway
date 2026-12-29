// The snapshot's lines read from the money check-in, each from a check-in
// built by hand: what can be spent now, the budget period, bills by payday,
// debts, the money plan, the trend and what needs attention. No database.

import { describe, expect, it } from 'vitest'
import {
  attentionLine,
  billsDueLine,
  checkinLines,
  debtsLine,
  moneyPlanLine,
  limitLine,
  periodLine,
  spendNowLine,
  trendLine,
  type LineFormat,
} from '../src/chat/snapshotLines.js'
import type { AttentionItem } from '../src/domain/coach.js'
import type { Spendable } from '../src/domain/spendable.js'
import { formatWholeCents } from '../src/lib/money.js'
import { checkin } from './fixtures/checkin.js'

/** Whole dollars, as the snapshot writes them. */
const format: LineFormat = { money: (cents) => formatWholeCents(cents), locale: 'en-US' }

/** What can be spent now, led by the budget, with a payday read from paychecks. */
function spendable(fields: Partial<Spendable> = {}): Spendable {
  return {
    safeCents: 90_000,
    shortfallCents: 0,
    overdraftCents: 0,
    planHeldCents: 0,
    cardChargesCents: 0,
    cardChargesSince: '2026-11-06',
    cardBillsCents: 0,
    uncoveredCents: 0,
    budgetLeftCents: 57_000,
    planLeftCents: null,
    leadCents: 57_000,
    limitedBy: 'budget',
    perDayCents: 4_100,
    daysToSpend: 14,
    cashKnown: true,
    payday: '2026-11-20',
    daysToPayday: 10,
    paydaySource: 'detected_income',
    paydayEstimate: false,
    note: null,
    problem: false,
    ...fields,
  }
}

const item = (
  topic: AttentionItem['topic'],
  priority: AttentionItem['priority'],
  tool: string,
) => ({
  topic,
  priority,
  tool,
  message: `Everyday Checking 4417 needs a look (${topic})`,
})

describe('what can be spent now', () => {
  it('leads with the figure and a day, until payday', () => {
    const line = spendNowLine(checkin({ spendable: spendable() }), format)
    expect(line).toBe('Can spend now: $570, $41 a day, before payday on Nov 20.')
  })

  it('says a guessed payday is a guess, and adds the note the dashboard shows', () => {
    const note = 'Checking may be $120 short of the bills before payday, best guess Nov 20.'
    const line = spendNowLine(
      checkin({ spendable: spendable({ paydayEstimate: true, leadCents: 0, note }) }),
      format,
    )
    expect(line).toBe(`Can spend now: $0, $41 a day, before payday, best guess Nov 20. ${note}`)
  })

  it('says nothing is known to spend, never $0, with neither a budget nor a checking balance', () => {
    const unknown =
      'Can spend now: not known (no budget and no checking balance yet), which is not $0.'
    expect(spendNowLine(checkin({ spendable: null }), format)).toBe(unknown)
    const none = spendable({ limitedBy: 'none', leadCents: 0, cashKnown: false })
    expect(spendNowLine(checkin({ spendable: none }), format)).toBe(unknown)
  })
})

describe('the spending limit', () => {
  it('gives what set it, what is spent, left, and where it is heading', () => {
    expect(limitLine(checkin(), format)).toBe(
      'Spending limit (the budgets, after goals, Nov 1 to Nov 30, 14 days to go): $800 spent of $2,000, $1,200 left; heading for $1,600.',
    )
  })

  it('says how far past the paycheck plan', () => {
    const past = checkin({
      limit: { by: 'plan', start: '2026-11-13', end: '2026-11-17', leftCents: -5_000 },
    })
    expect(limitLine(past, format)).toMatch(
      /^Spending limit \(this paycheck's plan, Nov 13 to Nov 17, 1 day to go\): .* \$50 past it;/,
    )
  })

  it('says so with neither a plan nor a budget', () => {
    expect(limitLine(checkin({ limit: null }), format)).toBe(
      'Spending limit: none yet, no paycheck plan is kept and no budgets are set.',
    )
  })
})

describe('the budget period', () => {
  it('gives all that is spent and last period by this day', () => {
    const line = periodLine(checkin({ budget: { previousSpentToDateCents: 70_000 } }), format)
    expect(line).toBe(
      'This budget period (Nov 1 to Nov 30, 14 days left): $800 spent, bills included; $700 by this day last period.',
    )
  })
})

describe('bills, debts and the trend', () => {
  it('gives the bills due by payday, or that none are tracked', () => {
    const tracked = checkin({
      bills: { count: 2, monthlyCents: 9_000 },
      cashFlow: { billsDueCents: 6_000 },
    })
    expect(billsDueLine(tracked, format)).toBe('Bills due by payday: $60.')
    expect(billsDueLine(checkin(), format)).toBe(
      'Bills due by payday: not known, no bills are tracked.',
    )
  })

  it('counts card payments the banks report, even with no bills tracked', () => {
    const cards = (statementCents: number | null, overdue = 0) =>
      checkin({
        cashFlow: {
          billsDueCents: 7_500,
          cardPayments: { count: 2, minimumCents: 7_500, statementCents, overdue },
        },
      })
    expect(billsDueLine(cards(240_000), format)).toBe(
      'Bills due by payday: $75, $75 of it 2 card minimums from the banks. Paying $2,400 of statement balances by their due dates avoids card interest. No other bills are tracked.',
    )
    expect(billsDueLine(cards(null, 1), format)).toBe(
      'Bills due by payday: $75, $75 of it 2 card minimums from the banks, 1 overdue. No other bills are tracked.',
    )
  })

  it("gives what is owed and when the owner's plan, or else the minimums, clear it", () => {
    const debts = {
      owedCents: 185_000,
      minimumsCents: 4_500,
      carried: { carriedCents: 185_000, carriedAprPercent: 24.99 },
      cardPlan: null,
      debtFreeDate: '2033-09-01',
      totalInterestCents: 182_400,
      interestChargedCents: null,
    }
    expect(debtsLine(checkin({ debts }), format)).toBe(
      'Debts: $1,850 owed on cards and loans, $45 a month in minimums; debt-free around September 2033 paying minimums ($1,824 interest).',
    )
    const planned = { ...debts, cardPlan: 'statement' as const, debtFreeDate: '2027-07-01' }
    expect(debtsLine(checkin({ debts: planned }), format)).toBe(
      "Debts: $1,850 owed on cards and loans, $45 a month in minimums; cards paid off around July 2027 on the owner's plan, Pay statements in full ($1,824 interest).",
    )
    const never = { ...debts, debtFreeDate: null }
    expect(debtsLine(checkin({ debts: never }), format)).toBe(
      'Debts: $1,850 owed on cards and loans, $45 a month in minimums.',
    )
    const charged = { ...never, interestChargedCents: 3_150 }
    expect(debtsLine(checkin({ debts: charged }), format)).toBe(
      'Debts: $1,850 owed on cards and loans, $45 a month in minimums, $32 interest on the latest statements.',
    )
    expect(debtsLine(checkin(), format)).toBe('Debts: no card or loan has a balance.')
  })

  it('says how the money plan shares out a paycheck', () => {
    expect(moneyPlanLine(checkin(), format)).toBe(
      'Money plan: Split with savings (spare money split between a starter safety fund and cards until the fund is full, then all to cards), highest rate first; a $1,000 starter safety fund getting 50% of what is free while it fills (get_money_plan compares the plans).',
    )
    const plan = (fields: object) =>
      moneyPlanLine(checkin({ moneyPlan: { ...checkin().moneyPlan, ...fields } }), format)
    expect(plan({ cardPlan: 'statement', payoffOrder: 'balance', starterCushionCents: 0 })).toBe(
      'Money plan: Pay statements in full (each card statement paid in full first), smallest balance first; no starter safety fund (get_money_plan compares the plans).',
    )
    expect(plan({ cardPlan: 'minimums' })).toMatch(
      /^Money plan: Minimum payments \(cards get only their minimums\),/,
    )
  })

  it('says which way net worth moved', () => {
    const down = checkin({ netWorth: { netWorthCents: 5_040_000, changeCents: -32_000 } })
    expect(trendLine(down, format)).toBe('Net worth: $50,400, down $320 over 30 days.')
    const up = checkin({ netWorth: { netWorthCents: 5_040_000, changeCents: 12_000 } })
    expect(trendLine(up, format)).toBe('Net worth: $50,400, up $120 over 30 days.')
    const still = checkin({ netWorth: { netWorthCents: 5_040_000, changeCents: 0 } })
    expect(trendLine(still, format)).toBe('Net worth: $50,400, unchanged over 30 days.')
  })
})

describe('what needs attention', () => {
  it('names the most urgent by topic and tool, never by the message', () => {
    const attention = [
      item('cash', 'now', 'get_cash_flow'),
      item('account', 'now', 'list_alerts'),
      item('bill', 'soon', 'list_bills'),
      item('goal', 'fyi', 'list_goals'),
      item('cleanup', 'fyi', 'list_transactions'),
    ]
    const line = attentionLine(checkin({ attention }))
    expect(line).toBe(
      'Needs attention, most urgent first: cash before payday, now (get_cash_flow); an account alert, now (list_alerts); a bill, soon (list_bills); and 2 more (get_checkin).',
    )
    expect(line).not.toMatch(/Everyday|4417/)
  })

  it('points an item at the check-in when its tool is not one Chat has', () => {
    const attention = [item('goal', 'soon', 'update_goal')]
    expect(attentionLine(checkin({ attention }))).toBe(
      'Needs attention, most urgent first: a goal, soon (get_checkin).',
    )
  })

  it('says when nothing needs attention', () => {
    expect(attentionLine(checkin())).toBe('Needs attention: nothing right now.')
  })
})

it('gives every line in the order the dashboard tells them', () => {
  const lines = checkinLines(checkin({ spendable: spendable() }), format)
  expect(lines.map((line) => line.split(':')[0])).toEqual([
    'Can spend now',
    'Spending limit (the budgets, after goals, Nov 1 to Nov 30, 14 days to go)',
    'This budget period (Nov 1 to Nov 30, 14 days left)',
    'Bills due by payday',
    'Debts',
    'Net worth',
    'Needs attention',
  ])
})
