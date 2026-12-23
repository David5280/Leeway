// Whether the cards are going down (cardDirection.ts): each paycheck's charges
// against its payments, tied to what the cards owe, and what can still go on
// them. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cardRoom } from '../src/domain/cardDirection.js'
import { keepSplit } from '../src/domain/playbook/keptPlans.js'
import { SPLIT_VERSION } from '../src/domain/playbook/split.js'
import { line } from '../src/domain/playbook/splitLine.js'
import { getSettings, mergeSettings, saveSettings } from '../src/domain/settings.js'
import { actionCaller } from './actionCaller.js'
import { CHOICE } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

describe('cardRoom', () => {
  const CARDS = new Set(['acme', 'beta'])
  const debt = (accountId: string, amountCents: number) => ({
    ...line({ kind: 'debt', label: accountId, amountCents, reason: '', accountId }),
    doneCents: 0,
    done: false,
  })
  const plan = { periodStart: '2026-11-13', nextPayday: '2026-11-27' }

  /** The room with this plan, on Nov 17 unless another day is given. */
  const room = (
    fields: { debts?: ReturnType<typeof debt>[]; ahead?: object | null; today?: string },
    soFar = { chargedCents: 0, paidCents: 0 },
    monthlyInterestCents = 0,
  ) => {
    const { debts = [], ahead = null, today = '2026-11-17' } = fields
    const playbook = { today, plan, split: { lines: debts }, ahead }
    return cardRoom(
      playbook as unknown as Parameters<typeof cardRoom>[0],
      CARDS,
      soFar,
      monthlyInterestCents,
    )
  }

  it('is what the plan pays the cards, less what went on them so far', () => {
    const debts = [debt('acme', 60_000), debt('beta', 5_000), debt('car-loan', 30_000)]
    expect(room({ debts }, { chargedCents: 20_000, paidCents: 0 })).toEqual({
      next: false,
      payday: '2026-11-13',
      until: '2026-11-27',
      paysCents: 65_000,
      chargedCents: 20_000,
      interestCents: 0,
      roomCents: 45_000,
    })
  })

  it('goes below zero once more went on than the plan pays', () => {
    const over = room({ debts: [debt('acme', 10_000)] }, { chargedCents: 25_000, paidCents: 0 })
    expect(over).toMatchObject({ roomCents: -15_000 })
  })

  it('counts what was really paid when that is more than planned', () => {
    const paid = { chargedCents: 0, paidCents: 90_000 }
    expect(room({ debts: [debt('acme', 60_000)] }, paid)).toMatchObject({ paysCents: 90_000 })
  })

  it('takes off a share of the month of interest for the days left only', () => {
    // 10 of the average month's 30.42 days, at $36.50 a month.
    expect(room({ debts: [debt('acme', 60_000)] }, undefined, 3_650)).toMatchObject({
      interestCents: 1_200,
      roomCents: 58_800,
    })
  })

  it('looks at the next paycheck, with nothing on the cards yet, once it is planned', () => {
    const ahead = {
      payday: '2026-11-27',
      nextPayday: '2026-12-11',
      debts: [{ accountId: 'acme', amountCents: 40_000 }],
    }
    const next = room(
      { debts: [debt('acme', 60_000)], ahead, today: '2026-11-26' },
      { chargedCents: 70_000, paidCents: 80_000 },
    )
    expect(next).toMatchObject({
      next: true,
      payday: '2026-11-27',
      until: '2026-12-11',
      paysCents: 40_000,
      chargedCents: 0,
      roomCents: 40_000,
    })
  })

  it('is null when the plan pays the cards nothing', () => {
    expect(room({ debts: [debt('car-loan', 30_000)] })).toBeNull()
    expect(room({})).toBeNull()
  })
})

describe('get_card_direction', () => {
  // The test clock reads Tue, Nov 17, 2026; paydays are every other Friday, Nov 13 one of them.
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const caller = actionCaller(() => ctx)
  const direction = () => caller.call('get_card_direction')

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
    const settings = mergeSettings(await getSettings(ctx.db), {
      period: {
        kind: 'paycheck',
        frequency: 'biweekly',
        anchorDate: '2026-11-13',
        semimonthlyDays: [1, 15],
      },
    })
    await saveSettings(ctx.db, settings)
    await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 100_000 })
  })

  async function addCard(fields: Parameters<typeof insertBankAccount>[1] = {}) {
    const card = { type: 'credit', subtype: 'credit card', name: 'Card', balanceCents: 500_000 }
    return (await insertBankAccount(ctx.db, { ...card, ...fields })).accountId
  }

  type Fields = Partial<Parameters<typeof insertBankTransaction>[2]>

  const charge = (accountId: string, date: string, amountCents: number, fields: Fields = {}) =>
    insertBankTransaction(ctx.db, accountId, {
      date,
      name: 'SHOP',
      amountCents,
      primary: 'GENERAL_MERCHANDISE',
      ...fields,
    })

  const pay = (accountId: string, date: string, amountCents: number) =>
    charge(accountId, date, -amountCents, {
      primary: 'LOAN_PAYMENTS',
      detailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
    })

  it('sets charges against payments a paycheck at a time, tied to what is owed', async () => {
    const one = await addCard({ balanceCents: 300_000 })
    const two = await addCard({ name: 'Red Card', balanceCents: 100_000 })
    await charge(one, '2026-09-20', 1_000) // Before the periods compared.
    await charge(one, '2026-10-02', 50_000) // A payday opens its own period.
    await pay(one, '2026-10-15', 20_000)
    await charge(two, '2026-10-16', 40_000)
    await charge(two, '2026-10-20', -5_000) // A refund takes a charge back.
    await pay(two, '2026-11-01', 60_000)
    await charge(one, '2026-11-14', 30_000)
    const result = await direction()
    expect(result?.periods).toEqual(
      [
        ['2026-10-02', '2026-10-16', false, 50_000, 20_000],
        ['2026-10-16', '2026-10-30', false, 35_000, 0],
        ['2026-10-30', '2026-11-13', false, 0, 60_000],
        ['2026-11-13', '2026-11-27', true, 30_000, 0],
      ].map(([start, end, current, chargedCents, paidCents]) => ({
        start,
        end,
        current,
        chargedCents,
        paidCents,
      })),
    )
    expect(result).toMatchObject({
      owedCents: 400_000,
      changeCents: 35_000,
      startedCents: 365_000,
    })
  })

  it('counts what moved the balance: left out of the budget too, never one still pending', async () => {
    const card = await addCard()
    await charge(card, '2026-09-20', 1_000)
    const leftOut = await charge(card, '2026-11-14', 10_000)
    await ctx.db.query('UPDATE transactions SET excluded = true WHERE id = $1', [leftOut])
    await charge(card, '2026-11-15', 7_000, { pending: true })
    // A payment the bank sent back is a payment undone, not spending.
    await pay(card, '2026-11-14', 40_000)
    await pay(card, '2026-11-16', -40_000)
    expect((await direction())?.periods.at(-1)).toMatchObject({
      chargedCents: 10_000,
      paidCents: 0,
    })
  })

  it('leaves out hidden cards, loans and checking', async () => {
    const card = await addCard({ balanceCents: 90_000 })
    await charge(card, '2026-09-20', 1_000)
    const hidden = await addCard({ hidden: true })
    const loan = await insertBankAccount(ctx.db, { type: 'loan', subtype: 'auto' })
    for (const id of [hidden, loan.accountId]) await charge(id, '2026-11-14', 10_000)
    expect(await direction()).toMatchObject({ owedCents: 90_000, changeCents: 0 })
  })

  it('leaves out a period from before the bank had history', async () => {
    const card = await addCard()
    await charge(card, '2026-10-20', 1_000)
    const starts = (await direction())?.periods.map((period) => period.start)
    expect(starts).toEqual(['2026-10-30', '2026-11-13'])
  })

  it("says what can still go on them, from the paycheck's own plan", async () => {
    const card = await addCard()
    await charge(card, '2026-09-20', 1_000)
    await charge(card, '2026-11-14', 15_000)
    const lines = [
      line({ kind: 'debt', label: 'Card', amountCents: 60_000, reason: '', accountId: card }),
    ]
    await keepSplit(
      ctx.db,
      { periodStart: '2026-11-13', nextPayday: '2026-11-27' },
      {
        version: SPLIT_VERSION,
        ...CHOICE,
        paycheckCents: 200_000,
        carriedCents: 0,
        lines,
        shortCents: 0,
        funCategoryIds: [],
      },
    )
    // No APR on the card, so no interest is guessed.
    expect((await direction())?.room).toEqual({
      next: false,
      payday: '2026-11-13',
      until: '2026-11-27',
      paysCents: 60_000,
      chargedCents: 15_000,
      interestCents: 0,
      roomCents: 45_000,
    })
  })

  it('has nothing to say without a card, enough history or anything owed', async () => {
    expect(await direction()).toBeNull()
    const card = await addCard({ balanceCents: 0 })
    expect(await direction()).toBeNull()
    await charge(card, '2026-11-14', 1_000)
    expect(await direction()).toBeNull() // One period alone compares with nothing.
    await charge(card, '2026-09-20', 1_000)
    expect(await direction()).not.toBeNull()
    await ctx.db.query('DELETE FROM transactions WHERE date > $1', ['2026-10-01'])
    expect(await direction()).toBeNull() // Paid off and unused.
  })
})
