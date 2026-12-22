// What was put on cards since payday comes out of safe to spend once, and only
// once (cardCharges.ts): refunds take some back, payments to a card are not
// spending, and what a bill or the money plan already holds for a card is not
// held again. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { chargesToCover, type NewCharges } from '../src/domain/cardCharges.js'
import { getCashFlow } from '../src/domain/cashFlow.js'
import { keepSplit } from '../src/domain/playbook/keptPlans.js'
import { SPLIT_VERSION } from '../src/domain/playbook/split.js'
import { line } from '../src/domain/playbook/splitLine.js'
import {
  getSettings,
  mergeSettings,
  saveSettings,
  type SettingsPatch,
} from '../src/domain/settings.js'
import { CHOICE } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

describe('chargesToCover', () => {
  const cover = (
    balanceCents: number | null,
    charged: Partial<NewCharges>,
    heldCents = 0,
  ): number =>
    chargesToCover(
      [{ id: 'acme', name: 'Acme Card', balanceCents }],
      new Map([['acme', { netCents: 0, pendingCents: 0, ...charged }]]),
      new Map([['acme', heldCents]]),
    ).reduce((sum, card) => sum + card.amountCents, 0)

  it('is every new charge while the card is owed at least that much', () => {
    expect(cover(300_000, { netCents: 50_000 })).toBe(50_000)
    expect(cover(50_000, { netCents: 50_000 })).toBe(50_000)
  })

  it('is no more than the card is still owed, so paying it off early counts', () => {
    expect(cover(20_000, { netCents: 50_000 })).toBe(20_000)
    expect(cover(0, { netCents: 50_000 })).toBe(0)
    // Overpaid: the card owes the owner.
    expect(cover(-5_000, { netCents: 50_000 })).toBe(0)
  })

  it('leaves out what the bills or the plan already hold for the card', () => {
    // $900 owed: $600 is held for the older part, so only $300 of the new is not.
    expect(cover(90_000, { netCents: 50_000 }, 60_000)).toBe(30_000)
    // All of the older balance is held and the new charges are on top of it.
    expect(cover(110_000, { netCents: 50_000 }, 60_000)).toBe(50_000)
    expect(cover(60_000, { netCents: 50_000 }, 60_000)).toBe(0)
  })

  it('counts a pending charge the balance may not show yet', () => {
    expect(cover(0, { netCents: 4_000, pendingCents: 4_000 })).toBe(4_000)
  })

  it('goes by the charges alone when the bank gives no balance', () => {
    expect(cover(null, { netCents: 50_000 }, 10_000)).toBe(40_000)
  })

  it('is nothing once refunds bring back as much, or with no charge at all', () => {
    expect(cover(80_000, { netCents: -2_000 })).toBe(0)
    expect(chargesToCover([{ id: 'x', name: 'X', balanceCents: 9 }], new Map(), new Map())).toEqual(
      [],
    )
  })
})

describe('card charges in safe to spend', () => {
  // The test clock reads Tue, Nov 17, 2026; paydays are Nov 13 and Nov 27.
  const TODAY = '2026-11-17'
  let ctx: Awaited<ReturnType<typeof createTestContext>>

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
    await setPeriod({
      kind: 'paycheck',
      frequency: 'biweekly',
      anchorDate: '2026-11-13',
      semimonthlyDays: [1, 15],
    })
    await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 100_000 })
  })

  const setPeriod = async (period: SettingsPatch['period']) =>
    saveSettings(ctx.db, mergeSettings(await getSettings(ctx.db), { period }))

  const flowNow = async () => getCashFlow(ctx.db, await getSettings(ctx.db), TODAY)

  /** A card owed this much, more than any test charges it. */
  async function addCard(fields: Parameters<typeof insertBankAccount>[1] = {}) {
    const card = { type: 'credit', subtype: 'credit card', name: 'Card', balanceCents: 500_000 }
    const { accountId } = await insertBankAccount(ctx.db, { ...card, ...fields })
    return accountId
  }

  const charge = (
    accountId: string,
    amountCents: number,
    fields: Partial<Parameters<typeof insertBankTransaction>[2]> = {},
  ) =>
    insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-14',
      name: 'SHOP',
      amountCents,
      primary: 'GENERAL_MERCHANDISE',
      ...fields,
    })

  it('takes out charges from payday on, pending ones too, less refunds, card by card', async () => {
    const one = await addCard({ name: 'Blue Card' })
    const two = await addCard({ name: 'Red Card' })
    await charge(one, 9_900, { date: '2026-11-12' }) // Before payday: the last paycheck's.
    await charge(one, 20_000, { date: '2026-11-13' })
    await charge(one, 5_000, { pending: true })
    await charge(one, -3_000)
    await charge(two, 8_000, { date: TODAY })
    expect(await flowNow()).toMatchObject({
      cardChargesSince: '2026-11-13',
      cardCharges: [
        { accountId: one, name: 'Test Blue Card', amountCents: 22_000 },
        { accountId: two, name: 'Test Red Card', amountCents: 8_000 },
      ],
      cardChargesCents: 30_000,
      safeCents: 70_000,
      uncoveredCents: 0,
    })
  })

  it('never takes a payment to the card for a refund, however it is known, nor one sent back for spending', async () => {
    const card = await addCard()
    await charge(card, 20_000)
    await charge(card, -40_000, { primary: 'LOAN_PAYMENTS' })
    await charge(card, -10_000, { primary: 'TRANSFER_IN' })
    // The owner filed this one as a transfer.
    const filed = await charge(card, -5_000, { primary: null })
    await ctx.db.query(
      `WITH moves AS (
         INSERT INTO categories (name, color, kind, position)
         VALUES ('Transfers', '#000000', 'transfer', 1) RETURNING id)
       UPDATE transactions SET category_id = (SELECT id FROM moves) WHERE id = $1`,
      [filed],
    )
    await charge(card, 40_000, { detailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' })
    expect(await flowNow()).toMatchObject({ cardChargesCents: 20_000, safeCents: 80_000 })
  })

  it('leaves out hidden cards, excluded charges, loans and spending from checking', async () => {
    const hidden = await addCard({ hidden: true })
    await charge(hidden, 10_000)
    const card = await addCard()
    const excluded = await charge(card, 10_000)
    await ctx.db.query('UPDATE transactions SET excluded = true WHERE id = $1', [excluded])
    const loan = await insertBankAccount(ctx.db, { type: 'loan', subtype: 'auto' })
    await charge(loan.accountId, 10_000)
    const checking = await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 0 })
    await charge(checking.accountId, 10_000)
    expect(await flowNow()).toMatchObject({ cardCharges: [], safeCents: 100_000 })
  })

  it('holds a dollar once when the paycheck plan already sends it to the card', async () => {
    // $900 owed, $500 of it new. The plan sends $600, which clears the older $400 first.
    const card = await addCard({ balanceCents: 90_000 })
    await charge(card, 50_000)
    const debt = line({
      kind: 'debt',
      label: 'Card',
      amountCents: 60_000,
      reason: '',
      accountId: card,
    })
    await keepSplit(
      ctx.db,
      { periodStart: '2026-11-13', nextPayday: '2026-11-27' },
      {
        version: SPLIT_VERSION,
        ...CHOICE,
        paycheckCents: 200_000,
        carriedCents: 0,
        lines: [debt],
        shortCents: 0,
        funCategoryIds: [],
      },
    )
    // $600 and $300 together: exactly the $900 the card is owed.
    expect(await flowNow()).toMatchObject({
      planHeldCents: 60_000,
      cardChargesCents: 30_000,
      safeCents: 10_000,
    })
  })

  it("holds a dollar once when the card's payment due before payday covers it", async () => {
    // Everything owed is new, and $25 of it is due as the minimum.
    const card = await addCard({ balanceCents: 30_000 })
    await charge(card, 30_000)
    await ctx.db.query(
      `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date, minimum_payment_cents)
       VALUES ($1, 'credit', '2026-11-20', 2500)`,
      [card],
    )
    expect(await flowNow()).toMatchObject({
      billsDueCents: 2_500,
      cardChargesCents: 27_500,
      safeCents: 70_000,
    })
  })

  it('counts from the start of the budget period while no payday is known', async () => {
    await setPeriod({ kind: 'monthly', startDay: 1 })
    const card = await addCard()
    await charge(card, 10_000, { date: '2026-10-31' })
    await charge(card, 4_000, { date: '2026-11-01' })
    expect(await flowNow()).toMatchObject({
      paydaySource: 'period_end',
      cardChargesSince: '2026-11-01',
      cardChargesCents: 4_000,
    })
  })
})
