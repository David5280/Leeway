// The Horizon read from stored data (horizon/read.ts), end to end through
// get_horizon. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CARDS, lookAhead, lookAtUsual } from '../src/domain/horizon/ahead.js'
import { CUSHION, FUND, ownersList } from '../src/domain/horizon/ownersList.js'
import { payoffMonth } from '../src/domain/payoff.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { MET_FUND } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

describe('ownersList', () => {
  const trip = { goalId: 'trip', name: 'Trip', remainingCents: 90_000 }
  const short = { ...MET_FUND, goalId: 'saved', starterShortCents: 100_000, shortCents: 400_000 }
  const split = { cardPlan: 'split' as const, cushionSharePercent: 40 }

  it('shares the cushion with the cards, then fills the fund and the goals', () => {
    const { order, goals } = ownersList(short, [trip], new Map([['trip', 5_000]]), split)
    expect(order).toEqual([CUSHION, CARDS, FUND, 'trip'])
    expect(goals).toEqual([
      expect.objectContaining({ id: CUSHION, remainingCents: 100_000, sharePercent: 40 }),
      expect.objectContaining({ id: FUND, remainingCents: 300_000, sharePercent: 100 }),
      expect.objectContaining({ id: 'trip', setAsideMonthlyCents: 5_000 }),
    ])
  })

  it('leaves out what is already full, and puts the cards last when only minimums are paid', () => {
    expect(ownersList(MET_FUND, [trip], new Map(), split).order).toEqual([CARDS, 'trip'])
    const minimums = { ...split, cardPlan: 'minimums' as const }
    expect(ownersList(MET_FUND, [trip], new Map(), minimums).order).toEqual(['trip', CARDS])
  })

  it('puts the cards before the cushion too when statements are paid in full', () => {
    const short = { ...MET_FUND, starterShortCents: 50_000, shortCents: 50_000 }
    const statement = { cardPlan: 'statement', cushionSharePercent: 50 } as const
    expect(ownersList(short, [], new Map(), statement).order).toEqual([CARDS, CUSHION])
  })
})

describe('get_horizon', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  })

  /** $3,000 in checking, $2,100 every two paychecks and $500 a month of spending. */
  async function paidOwner(): Promise<void> {
    const { accountId } = await insertBankAccount(ctx.db, {
      subtype: 'checking',
      balanceCents: 300_000,
    })
    await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
    for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
      await insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'ACME STORE',
        amountCents: 50_000,
      })
    }
  }

  /** A card owing its $1,500 statement at 24.99%, $40 of it due Nov 20. */
  async function card(name: string, statementCents = 150_000, interestCents: number | null = null) {
    const { accountId } = await insertBankAccount(ctx.db, {
      name,
      type: 'credit',
      balanceCents: statementCents,
    })
    await ctx.db.query(
      `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date,
         minimum_payment_cents, last_statement_balance_cents, interest_charged_cents)
       VALUES ($1, 'credit', '2026-11-20', 4000, $2, $3)`,
      [accountId, statementCents, interestCents],
    )
    await call('update_account', { id: accountId, aprPercent: 24.99 })
    return accountId
  }

  it('still says what is due before a plan can be made', async () => {
    await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 50_000 })
    await card('Acme Card')
    const horizon = await call('get_horizon')
    expect(horizon.now.moves).toEqual([
      expect.objectContaining({ kind: 'pay_debt', amountCents: 4_000, dueDate: '2026-11-20' }),
    ])
    expect(horizon.nextDollar.uses[0]).toMatchObject({ kind: 'debt', percent: 24.99 })
    expect(horizon).toMatchObject({ paychecks: null, ahead: null, later: null })
  })

  it('gives every dollar in checking a job, and none of them two', async () => {
    await paidOwner()
    await card('Acme Card')
    const { now } = await call('get_horizon')
    const moved = now.moves.reduce((sum, move) => sum + move.amountCents, 0)
    expect(moved + now.keptCents + now.funLeftCents + now.unplannedCents).toBe(now.cashCents)
    expect(now.shortCents).toBe(0)
  })

  it('counts a bill charged to a card in the paycheck it falls in, and in every month ahead', async () => {
    await paidOwner()
    await call('create_category', { name: 'Groceries', budgetCents: 40_000 })
    const cardId = await card('Acme Card')
    const read = async () => {
      const { ahead, paychecks } = await call('get_horizon')
      const { stretches } = paychecks!
      return {
        free: ahead!.facts.monthlyCents,
        everyday: stretches.map((stretch) => stretch.everydayCents),
        // The dates it is due on, each in the stretch that holds the day.
        insured: stretches.flatMap(({ due, from, to }) =>
          due.filter(({ name, date }) => name === 'Insurance' && date >= from && date <= to),
        ),
      }
    }
    const before = await read()
    await ctx.db.query(
      `INSERT INTO bills (name, amount_cents, cadence, anchor_date, account_id)
       VALUES ('Insurance', 26000, 'month', '2026-12-01', $1)`,
      [cardId],
    )
    const after = await read()
    expect(before.insured).toEqual([])
    expect(after.insured[0]).toMatchObject({ date: '2026-12-01', amountCents: 26_000 })
    expect(after.everyday).toEqual(before.everyday)
    // A month pays all of it, to the cent or so.
    expect(before.free - after.free).toBeCloseTo(26_000, -1)
  })

  it('sets what a usual month leaves beside the plan, the same figure get_monthly_totals gives', async () => {
    await paidOwner()
    await card('Acme Card', 500_000)
    const { facts, choice, usual } = (await call('get_horizon')).ahead!
    const { keptCents } = (await call('get_monthly_totals', {})).usual!
    expect(usual!.monthlyCents).toBe(keptCents)
    expect(usual!.plan).toEqual(lookAtUsual(facts, keptCents, choice))
    expect(lookAtUsual(facts, 0, choice)).toBeNull()
  })

  it('compares a lower rate with the very plan it gives', async () => {
    await paidOwner()
    await card('Acme Card', 500_000)
    const offer = { aprPercent: 0, months: 15, feePercent: 3 }
    const { result } = await call('try_lower_rate', offer)
    const { plan } = (await call('get_horizon')).ahead!
    expect(result!.stay).toEqual({ months: plan.doneIn[CARDS], costCents: plan.interestCents })
    expect(result!.move.feeCents).toBe(Math.round(result!.movedCents * 0.03))
    expect(result!.savesCents).toBe(plan.interestCents - result!.move.costCents)
  })

  it('leads with clearing a statement that is free of interest, then the other card', async () => {
    await paidOwner()
    const carried = await card('Acme Card', 500_000)
    const free = await card('Store Card', 60_000, 0)
    const { now, nextDollar, ahead, paychecks } = await call('get_horizon')
    // Both are due within days, so the one that keeps its minimum on time and more leads.
    expect(now.moves.find((move) => move.accountId === free)).toMatchObject({
      amountCents: 60_000,
      keepsFree: true,
      yearlyCents: 14_994,
    })
    expect(nextDollar.uses[0]).toMatchObject({ kind: 'free_statement', accountId: free })
    expect(ahead!.choice.order).toEqual([CUSHION, CARDS, FUND])
    // The cleared card has nothing due later; the other one still does.
    const later = paychecks!.stretches.slice(1).flatMap((stretch) => stretch.due)
    expect(later.map((item) => item.accountId)).toContain(carried)
    const spareFor = (index: number) => {
      const { startCents, everydayCents, due } = paychecks!.stretches[index]!
      const kept = due.filter((item) => item.accountId !== free)
      return startCents - everydayCents - kept.reduce((sum, item) => sum + item.amountCents, 0)
    }
    expect(paychecks!.spareCents).toEqual(paychecks!.stretches.map((_, index) => spareFor(index)))
  })

  it('leaves a statement a later paycheck can finish in time out of the next dollar’s uses', async () => {
    await paidOwner()
    const free = await card('Store Card', 400_000, 0)
    await ctx.db.query(`UPDATE account_liabilities SET next_payment_due_date = '2026-12-12'`)
    const { nextDollar, paychecks, now } = await call('get_horizon')
    expect(now.moves.some((move) => move.keepsFree)).toBe(false)
    expect(paychecks!.finishes).toMatchObject([
      { accountId: free, payday: '2026-12-11', dueDate: '2026-12-12' },
    ])
    expect(nextDollar.uses.map((use) => use.kind)).toEqual(['invest', 'savings'])
  })

  it('looks at whole paychecks, and names the tightest', async () => {
    await paidOwner()
    await call('create_bill', {
      name: 'Rent',
      amountCents: 120_000,
      cadence: 'month',
      anchorDate: '2026-12-01',
    })
    const { paychecks } = await call('get_horizon')
    expect(paychecks!.stretches.map((stretch) => stretch.from)).toEqual([
      '2026-11-17',
      '2026-11-27',
      '2026-12-11',
    ])
    expect(paychecks!.stretches.slice(1).every((one) => one.startCents === 210_000)).toBe(true)
    expect(paychecks!.tightest).toBe(1)
  })

  it('works out the same months ahead as the app does from its facts', async () => {
    await paidOwner()
    await card('Acme Card', 500_000)
    await call('create_goal', { name: 'Trip', targetCents: 200_000 })
    const { ahead } = await call('get_horizon')
    expect(ahead!.choice.order).toHaveLength(4)
    expect(lookAhead(ahead!.facts, ahead!.choice)).toEqual(ahead!.plan)
  })

  it.each(['split', 'statement', 'minimums'] as const)(
    'gives the debt-free date and the interest every other screen gives, paying by %s',
    async (cardPlan) => {
      await paidOwner()
      await card('Acme Card', 700_000)
      await card('Store Card', 400_000, 0)
      await call('update_settings', { savingsPlan: { cardPlan } })
      const { ahead, today } = await call('get_horizon')
      const months = ahead!.plan.doneIn[CARDS]!
      const { options } = (await call('get_money_plan'))!
      const { outlook } = options.find((option) => option.cardPlan === cardPlan)!
      const { yourPlan, chosen, ...plans } = await call('plan_debt_payoff', {})
      // What is sent today is the same money on every screen, so it brings each date as near.
      if (cardPlan !== 'minimums') expect(ahead!.choice.toCardsCents).toBeGreaterThan(0)
      expect(outlook).toMatchObject({ months, totalInterestCents: ahead!.plan.interestCents })
      expect(yourPlan).toMatchObject({ months, debtFreeDate: payoffMonth(today, months) })
      if (cardPlan === 'statement') expect(plans[chosen].months).toBe(months)
    },
  )

  it('is done sooner on every screen with a loan that ends on the way', async () => {
    await paidOwner()
    await card('Acme Card', 2_500_000)
    await call('update_settings', { savingsPlan: { cardPlan: 'statement' } })
    const loan = await call('create_bill', {
      name: 'Boat loan',
      amountCents: 60_000,
      cadence: 'month',
      anchorDate: '2026-11-20',
    })
    const before = (await call('get_horizon')).ahead!.plan.doneIn[CARDS]!
    expect((await call('get_horizon')).finished).toEqual([])
    await call('update_bill', { id: loan.id, lastDueOn: '2026-12-20' })
    const { ahead } = await call('get_horizon')
    const months = ahead!.plan.doneIn[CARDS]!
    expect(ahead!.facts.endings).toMatchObject([
      { name: 'Boat loan', monthlyCents: 60_000, inMonths: 1 },
    ])
    expect(months).toBeLessThan(before)
    const { yourPlan, chosen, ...plans } = await call('plan_debt_payoff', {})
    expect(yourPlan!.months).toBe(months)
    expect(plans[chosen].months).toBe(months)
  })

  it('counts the same free money a month whichever paycheck the rent falls in', async () => {
    await paidOwner()
    const rent = { name: 'Rent', amountCents: 90_000, cadence: 'month' } as const
    const { id } = await call('create_bill', { ...rent, anchorDate: '2026-11-20' })
    const monthly = async () => (await call('get_horizon')).ahead!.facts.monthlyCents
    const dueNow = await monthly()
    // After the next payday, so this paycheck pays none of it.
    await call('update_bill', { id, anchorDate: '2026-12-05' })
    expect(await monthly()).toBe(dueNow)
  })

  it('has a paycheck with room keep what a later one lacks, and today’s when none has', async () => {
    await paidOwner()
    await card('Acme Card', 500_000)
    const due = (name: string, amountCents: number, anchorDate: string) =>
      call('create_bill', { name, amountCents, cadence: 'month', anchorDate })
    // The Dec 11 paycheck has more due than it brings in; the one on Nov 27 has nothing.
    await due('Rent', 130_000, '2026-12-14')
    await due('Tuition', 90_000, '2026-12-15')
    const roomy = (await call('get_horizon')).paychecks!
    expect(roomy).toMatchObject({
      heldCents: 0,
      kept: [{ from: '2026-11-27', payday: '2026-12-11' }],
    })
    expect(Math.min(...roomy.spareCents.slice(1))).toBeGreaterThanOrEqual(0)
    // Nor can that one now, so today's plan keeps it instead of sending it to the card.
    await due('Insurance', 190_000, '2026-12-02')
    const { now, paychecks } = await call('get_horizon')
    const { split } = await call('get_payday_playbook')
    const line = split!.lines.find((one) => one.kind === 'next_bills')!
    expect(line.amountCents).toBe(paychecks!.heldCents)
    expect(paychecks!.kept.every((one) => one.from === null)).toBe(true)
    expect(Math.min(...paychecks!.spareCents.slice(1))).toBeGreaterThanOrEqual(0)
    const moved = now.moves.reduce((sum, move) => sum + move.amountCents, 0)
    expect(moved + now.keptCents + now.funLeftCents + now.unplannedCents).toBe(now.cashCents)
  })

  it('fills goals in the owner’s order, in the paycheck plan and the months ahead alike', async () => {
    await paidOwner()
    // The emergency fund comes before any goal, so it is full.
    const fund = await call('create_goal', { name: 'Emergency fund', targetCents: 2_000_000 })
    await call('add_to_goal', { id: fund.id, amountCents: 2_000_000 })
    const someday = await call('create_goal', { name: 'Someday', targetCents: 5_000 })
    const dated = { name: 'Soon', targetCents: 5_000, targetDate: '2026-12-20' }
    const soon = await call('create_goal', dated)
    const ordered = async () => {
      const { ahead, now } = await call('get_horizon')
      const saves = now.moves.flatMap((move) => (move.goalId ? [move.goalId] : []))
      return { list: ahead!.choice.order.filter((id) => id !== CARDS), saves }
    }
    const ids = [someday.id, soon.id]
    const before = await ordered()
    expect(before.list.filter((id) => ids.includes(id))).toEqual(ids)
    expect(before.saves.filter((id) => ids.includes(id))).toEqual(ids)
    await call('reorder_goals', { ids: [soon.id] })
    const after = await ordered()
    expect(after.list.filter((id) => ids.includes(id))).toEqual([soon.id, someday.id])
    expect(after.saves.filter((id) => ids.includes(id))).toEqual([soon.id, someday.id])
  })

  it('looks as far as retirement once it knows a birth year', async () => {
    await paidOwner()
    expect((await call('get_horizon')).later).toBeNull()
    await call('update_settings', { retirement: { birthYear: 1990 } })
    const { later, ahead } = await call('get_horizon')
    expect(later).toMatchObject({
      age: 36,
      atAge: 65,
      monthsToGo: 348,
      monthlyCents: ahead!.facts.monthlyCents,
    })
    expect(later!.addedBand.low).toBeLessThan(later!.addedBand.mid)
    expect(later!.addedBand.mid).toBeLessThan(later!.addedBand.high)
  })
})
