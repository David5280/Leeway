// Safe to spend until payday (cashFlow.ts) and the budget's room held to it
// (spendable.ts): available cash in checking, less bills before payday and any
// overdraft, never below zero, with the shortfall apart.

import { describe, expect, it } from 'vitest'
import type { BudgetSummary } from '../src/domain/budget.js'
import type { BillDue } from '../src/domain/billsAhead.js'
import { accountCash, daysToSpend, safeToSpend } from '../src/domain/cashFlow.js'
import type { Payday } from '../src/domain/pay/payday.js'
import { withRoom } from '../src/domain/budgetRoom.js'
import { settingsSchema } from '../src/domain/settings.js'
import { dailyRoom, roomLeads, spendable, tighterRoom } from '../src/domain/spendable.js'
import { untilWords } from '../src/domain/spendableNote.js'
import { formatCents } from '../src/lib/money.js'

const TODAY = '2026-11-17'
const money = (cents: number) => formatCents(cents)

const payday = (fields: Partial<Payday> = {}): Payday => ({
  date: '2026-11-30',
  source: 'detected_income',
  amountCents: 210_000,
  cadence: 'semimonth',
  estimate: false,
  ...fields,
})

const bill = (name: string, dueDate: string, amountCents: number): BillDue => ({
  billId: name,
  name,
  dueDate,
  amountCents,
  overdue: dueDate < TODAY,
})

/** Checking with $178 available of a $250 balance: pending charges already out. */
const everyday = { availableCents: 17_800, balanceCents: 25_000 }

/** A budget period with this much room left after goals, 13 days to go counting today. */
function budget(leewayCents: number, safePerDayCents = Math.floor(leewayCents / 13)) {
  return {
    period: { offset: 0, daysLeft: 12, daysToSpend: 13 },
    totals: { budgetedCents: leewayCents ? 300_000 : 0, leewayCents, safePerDayCents },
  } as BudgetSummary
}

describe('accountCash', () => {
  it('takes the lower of the two balances, and owes back what an overdrawn account is below zero', () => {
    // Pending charges bring available below the balance.
    expect(accountCash(everyday)).toEqual({ cashCents: 17_800, overdraftCents: 0 })
    // $9,000 available on a $1,000 balance is mostly an overdraft line: borrowing, not cash.
    expect(accountCash({ availableCents: 900_000, balanceCents: 100_000 })).toEqual({
      cashCents: 100_000,
      overdraftCents: 0,
    })
    expect(accountCash({ availableCents: 70_000, balanceCents: null })).toEqual({
      cashCents: 70_000,
      overdraftCents: 0,
    })
    expect(accountCash({ availableCents: null, balanceCents: null })).toEqual({
      cashCents: 0,
      overdraftCents: 0,
    })
    expect(accountCash({ availableCents: null, balanceCents: 40_000 })).toEqual({
      cashCents: 40_000,
      overdraftCents: 0,
    })
    // Overdrawn: nothing to spend, and the lower balance is what it needs back.
    expect(accountCash({ availableCents: 0, balanceCents: -14_210 })).toEqual({
      cashCents: 0,
      overdraftCents: 14_210,
    })
    expect(accountCash({ availableCents: -3_000, balanceCents: 1_000 })).toEqual({
      cashCents: 0,
      overdraftCents: 3_000,
    })
  })

  it('counts nothing to spend in an overdrawn account that overdraft protection shows money in', () => {
    // $50 below zero with $450 of protection available: credit owed back, not cash.
    expect(accountCash({ availableCents: 45_000, balanceCents: -5_000 })).toEqual({
      cashCents: 0,
      overdraftCents: 5_000,
    })
    const flow = safeToSpend(
      [{ availableCents: 45_000, balanceCents: -5_000 }, everyday],
      [],
      payday(),
      TODAY,
    )
    expect(flow).toMatchObject({ cashCents: 17_800, overdraftCents: 5_000, safeCents: 12_800 })
  })
})

describe('safeToSpend', () => {
  it('is the cash in checking until payday, a day at a time counting today', () => {
    const flow = safeToSpend([everyday], [], payday(), TODAY)
    expect(flow).toMatchObject({
      cashKnown: true,
      cashCents: 17_800,
      safeCents: 17_800,
      shortfallCents: 0,
      daysUntilPayday: 13,
      perDayCents: 1_369,
    })
  })

  it('takes out bills before payday, and says how far they outrun the cash', () => {
    const fits = safeToSpend([everyday], [bill('Phone', '2026-11-20', 6_000)], payday(), TODAY)
    expect(fits).toMatchObject({ billsDueCents: 6_000, safeCents: 11_800, shortfallCents: 0 })
    const short = safeToSpend(
      [everyday],
      [bill('Phone', '2026-11-20', 6_000), bill('Power', '2026-11-25', 14_000)],
      payday(),
      TODAY,
    )
    expect(short).toMatchObject({ safeCents: 0, shortfallCents: 2_200, perDayCents: 0 })
  })

  it('takes out what an overdrawn account needs to get back to zero', () => {
    const overdrawn = { availableCents: 0, balanceCents: -14_210 }
    expect(safeToSpend([everyday, overdrawn], [], payday(), TODAY)).toMatchObject({
      cashCents: 17_800,
      overdraftCents: 14_210,
      safeCents: 3_590,
      shortfallCents: 0,
    })
    expect(safeToSpend([overdrawn], [], payday(), TODAY)).toMatchObject({
      safeCents: 0,
      shortfallCents: 14_210,
    })
  })

  it('knows no cash without a checking balance, rather than calling it zero', () => {
    const flow = safeToSpend(
      [{ availableCents: null, balanceCents: null }],
      [bill('Rent', '2026-11-20', 150_000)],
      payday(),
      TODAY,
    )
    expect(flow).toMatchObject({ cashKnown: false, safeCents: 0, shortfallCents: 0 })
  })
  it('counts a deposit still pending, which can bring an overdrawn account back to zero', () => {
    expect(accountCash({ ...everyday, pendingInCents: 300_500 })).toEqual({
      cashCents: 318_300,
      overdraftCents: 0,
    })
    expect(accountCash({ availableCents: 0, balanceCents: -5_000, pendingInCents: 2_000 })).toEqual(
      { cashCents: 0, overdraftCents: 3_000 },
    )
  })
})

describe('spendable', () => {
  const room = (leewayCents: number, flow = safeToSpend([everyday], [], payday(), TODAY)) =>
    spendable(budget(leewayCents), flow, money, 'en-US')

  it('leads with the cash when it is less than the budget has left, and says why in one line', () => {
    expect(room(140_400)).toMatchObject({
      budgetLeftCents: 140_400,
      safeCents: 17_800,
      leadCents: 17_800,
      limitedBy: 'cash',
      perDayCents: 1_369,
      note: 'Your budget has $1,404 left, but you have $178 you can safely spend before payday on Nov 30.',
      problem: false,
    })
  })

  it('leads with the budget when checking can cover it, with no note', () => {
    expect(room(10_000)).toMatchObject({
      leadCents: 10_000,
      limitedBy: 'budget',
      perDayCents: 769,
      note: null,
      problem: false,
    })
  })

  it('says what checking still allows once the budgets are overspent, without calling it a problem', () => {
    expect(room(-6_192)).toMatchObject({
      leadCents: -6_192,
      limitedBy: 'budget',
      perDayCents: 0,
      note: 'Your budgets are $61.92 over, but you still have $178 you can safely spend before payday on Nov 30.',
      problem: false,
    })
    // With nothing safe in checking either, the shortfall or the red figure says it.
    const empty = safeToSpend([{ availableCents: 0, balanceCents: 0 }], [], payday(), TODAY)
    expect(room(-6_192, empty).note).toBeNull()
  })

  it('says what the money plan holds back, beside the budget or alone, and never as a problem', () => {
    const plan = {
      holds: [{ kind: 'debt' as const, label: 'Acme Card', accountId: 'acme', amountCents: 5_000 }],
      spendingLeftCents: null,
    }
    const held = safeToSpend([everyday], [], payday(), TODAY, plan)
    expect(room(140_400, held)).toMatchObject({
      leadCents: 12_800,
      planHeldCents: 5_000,
      note: 'Your budget has $1,404 left, but you have $128 you can safely spend before payday on Nov 30. That is after $50 your money plan holds for cards, savings and later bills.',
      problem: false,
    })
    // Nothing budgeted: the cash leads, and the hold still needs its why.
    expect(room(0, held).note).toBe(
      'You can safely spend $128 before payday on Nov 30. That is after $50 your money plan holds for cards, savings and later bills.',
    )
    const overdrawn = safeToSpend(
      [everyday, { availableCents: 0, balanceCents: -1_000 }],
      [],
      payday(),
      TODAY,
      plan,
    )
    expect(room(0, overdrawn).note).toBe(
      'You can safely spend $118 before payday on Nov 30. That is after $50 your money plan holds for cards, savings and later bills and $10 to bring an overdraft back to zero.',
    )
  })

  describe('with charges on cards since payday', () => {
    /** The $178 in checking, with this much on a card since Nov 13. */
    const charged = (amountCents: number, holdCents = 0, bills: BillDue[] = []) =>
      safeToSpend(
        [everyday],
        bills,
        payday(),
        TODAY,
        {
          holds: [{ kind: 'goal', label: 'Trip', accountId: null, amountCents: holdCents }],
          spendingLeftCents: null,
        },
        {
          since: '2026-11-13',
          cards: [{ accountId: 'acme', name: 'Acme Card', amountCents }],
        },
      )

    it('takes them out of the cash, and says so', () => {
      expect(room(140_400, charged(7_800))).toMatchObject({
        leadCents: 10_000,
        safeCents: 10_000,
        cardChargesCents: 7_800,
        uncoveredCents: 0,
        note: 'Your budget has $1,404 left, but you have $100 you can safely spend before payday on Nov 30. That is after $78 you still owe on card charges since Nov 13.',
      })
      expect(room(0, charged(7_800, 5_000)).note).toBe(
        'You can safely spend $50 before payday on Nov 30. That is after $78 you still owe on card charges since Nov 13 and $50 your money plan holds for cards, savings and later bills.',
      )
    })

    it('says nothing is safe to spend, and why, once they use up the cash', () => {
      const past = room(-20_000, charged(30_000))
      expect(past).toMatchObject({
        safeCents: 0,
        shortfallCents: 0,
        uncoveredCents: 12_200,
        note: 'Nothing is safe to spend before payday on Nov 30: the $300 you still owe on card charges since Nov 13 is $122 more than checking has left.',
        problem: false,
      })
      expect(room(0, charged(17_800)).note).toBe(
        'Nothing is safe to spend before payday on Nov 30: the $178 you still owe on card charges since Nov 13 takes all that checking has left.',
      )
      // The budget still has room, so the note says why none of it can be spent.
      expect(room(140_400, charged(30_000))).toMatchObject({
        leadCents: 0,
        limitedBy: 'cash',
        note: 'Your budget has $1,404 left, but nothing is safe to spend before payday on Nov 30: the $300 you still owe on card charges since Nov 13 is $122 more than checking has left.',
      })
    })

    it('says when the money plan had used the cash up before them', () => {
      expect(room(0, charged(1_000, 20_000)).note).toBe(
        'Nothing is safe to spend before payday on Nov 30: checking has nothing left for the $10 you still owe on card charges since Nov 13, after $200 your money plan holds for cards, savings and later bills.',
      )
    })

    it('leads with the bills when those alone fall short: they are due first', () => {
      const flow = charged(30_000, 0, [bill('Rent', '2026-11-20', 20_000)])
      expect(flow).toMatchObject({ shortfallCents: 2_200, uncoveredCents: 32_200 })
      expect(room(0, flow).note).toBe('Checking is $22 short of the bills before payday on Nov 30.')
    })

    it('never says how far past the cash they are with no checking balance known', () => {
      const unknown = safeToSpend([], [], payday(), TODAY, undefined, {
        since: '2026-11-13',
        cards: [{ accountId: 'acme', name: 'Acme Card', amountCents: 5_000 }],
      })
      expect(unknown).toMatchObject({ safeCents: 0, uncoveredCents: 0, cashKnown: false })
    })
  })

  describe('with bills still to go on a card before payday', () => {
    /** The $178 in checking, a streaming bill this size, and this much on the card since Nov 13. */
    const riding = (billCents: number, chargedCents = 0) =>
      safeToSpend(
        [everyday],
        [],
        payday(),
        TODAY,
        undefined,
        {
          since: '2026-11-13',
          cards: [{ accountId: 'acme', name: 'Acme Card', amountCents: chargedCents }],
        },
        [
          {
            ...bill('Streaming', '2026-11-20', billCents),
            billId: 'streaming',
            cardId: 'acme',
            cardName: 'Acme Card',
          },
        ],
      )

    it('takes them out before they are charged, never as a shortfall', () => {
      expect(room(140_400, riding(7_800))).toMatchObject({
        leadCents: 10_000,
        cardBillsCents: 7_800,
        shortfallCents: 0,
        note: 'Your budget has $1,404 left, but you have $100 you can safely spend before payday on Nov 30. That is after $78 for bills that still go on your cards.',
      })
      expect(room(0, riding(7_800, 5_000)).note).toBe(
        'You can safely spend $50 before payday on Nov 30. That is after $50 you still owe on card charges since Nov 13 and $78 for bills that still go on your cards.',
      )
    })

    it('leaves the same once one is charged', () => {
      expect(riding(0, 7_800).safeCents).toBe(riding(7_800).safeCents)
    })

    it('says so when they use up the cash, alone or beside the charges', () => {
      expect(riding(30_000)).toMatchObject({ safeCents: 0, uncoveredCents: 12_200 })
      expect(room(0, riding(30_000)).note).toBe(
        'Nothing is safe to spend before payday on Nov 30: the $300 for bills that still go on your cards is $122 more than checking has left.',
      )
      expect(room(0, riding(10_000, 12_800)).note).toBe(
        'Nothing is safe to spend before payday on Nov 30: the $128 you still owe on card charges since Nov 13 is $50 more than checking has left, after $100 for bills that still go on your cards.',
      )
    })
  })

  it('is red only for an overdraft or a shortfall', () => {
    const overdrawn = safeToSpend(
      [everyday, { availableCents: 0, balanceCents: -5_000 }],
      [],
      payday(),
      TODAY,
    )
    expect(room(140_400, overdrawn)).toMatchObject({
      safeCents: 12_800,
      problem: true,
      note: 'Your budget has $1,404 left, but you have $128 you can safely spend before payday on Nov 30. That is after $50 to bring an overdraft back to zero.',
    })
    // The budget leads and checking covers it: the overdrawn account's own
    // alert says what it needs, so the budget's figure carries no red line.
    expect(room(10_000, overdrawn)).toMatchObject({
      leadCents: 10_000,
      limitedBy: 'budget',
      problem: false,
      note: null,
    })
    const short = safeToSpend([everyday], [bill('Rent', '2026-11-20', 30_000)], payday(), TODAY)
    expect(room(140_400, short)).toMatchObject({
      leadCents: 0,
      problem: true,
      note: 'Checking is $122 short of the bills before payday on Nov 30.',
    })
  })

  it('says when payday is a guess, or not found, so the end of the period stands in', () => {
    const estimate = safeToSpend([everyday], [], payday({ estimate: true }), TODAY)
    expect(room(140_400, estimate).note).toBe(
      'Your budget has $1,404 left, but you have $178 you can safely spend before payday, best guess Nov 30.',
    )
    const periodEnd = safeToSpend(
      [everyday],
      [],
      payday({ date: '2026-12-01', source: 'period_end', amountCents: null, cadence: null }),
      TODAY,
    )
    expect(room(140_400, periodEnd).note).toBe(
      'Your budget has $1,404 left, but you have $178 you can safely spend by Nov 30, when this budget period ends (no payday found yet).',
    )
    expect(
      untilWords(
        { payday: '2026-11-30', paydaySource: 'pay_period', paydayEstimate: false },
        'en-US',
      ),
    ).toBe('before payday on Nov 30')
  })

  it('goes by the budget alone while no checking balance is known', () => {
    const unknown = safeToSpend([], [], payday(), TODAY)
    expect(room(140_400, unknown)).toMatchObject({
      leadCents: 140_400,
      limitedBy: 'budget',
      perDayCents: 10_800,
      note: null,
      problem: false,
    })
  })

  it("goes by the paycheck plan's spending money while a split is kept, a day until payday", () => {
    const plan = (spendingLeftCents: number) =>
      safeToSpend([{ availableCents: 200_000, balanceCents: 200_000 }], [], payday(), TODAY, {
        holds: [],
        spendingLeftCents,
      })
    // The plan leads over a budget with more room: 13 days to payday, counting today.
    expect(room(140_400, plan(65_000))).toMatchObject({
      planLeftCents: 65_000,
      budgetLeftCents: 140_400,
      leadCents: 65_000,
      limitedBy: 'plan',
      perDayCents: 5_000,
      note: null,
    })
    // Spent past the plan while checking still has room.
    expect(room(140_400, plan(-4_000))).toMatchObject({
      leadCents: -4_000,
      limitedBy: 'plan',
      note: "You've spent $40 past your paycheck plan, but you still have $2,000 you can safely spend before payday on Nov 30.",
    })
  })

  it('leads with the cash when the paycheck plan has more left than checking covers', () => {
    const flow = safeToSpend([everyday], [], payday(), TODAY, {
      holds: [],
      spendingLeftCents: 65_000,
    })
    expect(room(140_400, flow)).toMatchObject({
      leadCents: 17_800,
      limitedBy: 'cash',
      note: 'Your paycheck plan has $650 left to spend, but you have $178 you can safely spend before payday on Nov 30.',
    })
  })

  it("tells which room leads, the plan's or the budget's", () => {
    expect(roomLeads({ limitedBy: 'plan' })).toBe(true)
    expect(roomLeads({ limitedBy: 'budget' })).toBe(true)
    expect(roomLeads({ limitedBy: 'cash' })).toBe(false)
    expect(roomLeads({ limitedBy: 'none' })).toBe(false)
  })

  it('reads a day as the lesser of the budget and the cash, or whichever is known', () => {
    expect(dailyRoom({ cents: 13_000, days: 13 }, { cents: 5_500, days: 11 })).toBe(500)
    expect(dailyRoom(null, { cents: 5_500, days: 11 })).toBe(500)
    expect(dailyRoom({ cents: 13_000, days: 13 }, null)).toBe(1_000)
    // Never below zero, and nothing to go by is nothing a day.
    expect(dailyRoom({ cents: -2_000, days: 4 }, null)).toBe(0)
    expect(dailyRoom(null, null)).toBe(0)
  })

  it("keeps the days of whichever room gives the lesser day, the budget's on a tie", () => {
    const budget = { cents: 13_000, days: 13 }
    expect(tighterRoom(budget, { cents: 5_500, days: 11 })).toEqual({ perDayCents: 500, days: 11 })
    expect(tighterRoom(budget, { cents: 50_000, days: 5 })).toEqual({
      perDayCents: 1_000,
      days: 13,
    })
    expect(tighterRoom(budget, { cents: 5_000, days: 5 })).toEqual({ perDayCents: 1_000, days: 13 })
    // A payday tomorrow still leaves today: never fewer than one day.
    expect(tighterRoom(null, { cents: 900, days: 0 })).toEqual({ perDayCents: 900, days: 1 })
    expect(tighterRoom(null, null)).toBeNull()
  })
})

describe('withRoom', () => {
  it('says the budget is left after goals, in whole dollars as the hero shows it', () => {
    const summary = {
      period: { offset: 0, daysLeft: 12, daysToSpend: 13 },
      totals: { budgetedCents: 300_000, setAsideCents: 20_000, leewayCents: 140_420 },
    } as BudgetSummary
    const flow = safeToSpend([everyday], [], payday(), TODAY)
    expect(withRoom(summary, flow, settingsSchema.parse({})).spendable!.note).toBe(
      'Your budget has $1,404 left after goals, but you have $178 you can safely spend before payday on Nov 30.',
    )
  })
})

describe('daysToSpend', () => {
  it('counts today through the day before payday, never fewer than one', () => {
    expect(daysToSpend('2026-11-17', '2026-11-27')).toBe(10)
    expect(daysToSpend('2026-11-26', '2026-11-27')).toBe(1)
    expect(daysToSpend('2026-11-27', '2026-11-27')).toBe(1)
  })
})
