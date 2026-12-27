// What a card's yearly fee comes to after its credits (cardYearFees.ts), alone
// and through get_card_year_fees. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cardYearFeesOf, type CardLine } from '../src/domain/cardYearFees.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const NAMES = new Map([
  ['card', 'Acme Travel Card'],
  ['other', 'Acme Club Card'],
])
const TODAY = '2026-11-17'

const line = (date: string, name: string, dollars: number, accountId = 'card'): CardLine => ({
  ...{ accountId, date, name, shown: name, amountCents: dollars * 100 },
})
const FEE = line('2026-03-01', 'ANNUAL MEMBERSHIP FEE', 600)
const feesOf = (...lines: CardLine[]) => cardYearFeesOf(lines, NAMES, TODAY)

describe('cardYearFeesOf', () => {
  it('takes the credits since the last fee off it, by name, the most money first', () => {
    const fees = feesOf(
      line('2025-03-01', 'ANNUAL MEMBERSHIP FEE', 450),
      line('2026-02-20', 'TRAVEL CREDIT', -50),
      FEE,
      line('2026-06-10', 'DINING CREDIT', -100),
      line('2026-07-03', 'TRAVEL CREDIT', -120),
      line('2026-04-19', 'TRAVEL CREDIT', -30),
    )
    expect(fees).toEqual([
      {
        ...{ accountId: 'card', accountName: 'Acme Travel Card' },
        ...{ feeCents: 60_000, paidOn: '2026-03-01', beforeCents: 45_000, nextOn: '2027-03-01' },
        credits: [
          { name: 'TRAVEL CREDIT', totalCents: 15_000, count: 2, lastOn: '2026-07-03' },
          { name: 'DINING CREDIT', totalCents: 10_000, count: 1, lastOn: '2026-06-10' },
        ],
        ...{ creditsCents: 25_000, costCents: 35_000 },
      },
    ])
  })

  it('puts credits of the same size in order by name', () => {
    const [fee] = feesOf(
      FEE,
      line('2026-05-01', 'TRAVEL CREDIT', -10),
      line('2026-05-02', 'DINING CREDIT', -10),
    )
    expect(fee!.credits.map(({ name }) => name)).toEqual(['DINING CREDIT', 'TRAVEL CREDIT'])
  })

  it.each([
    ['a payment', 'CREDIT CARD PAYMENT'],
    ['money moved', 'BALANCE TRANSFER CREDIT'],
    ['a credit lent in a dispute', 'PROVISIONAL CREDIT'],
    ['a refund', 'SHOE SHOP'],
  ])('counts %s as no credit', (_what, name) => {
    expect(feesOf(FEE, line('2026-05-01', name, -90))).toMatchObject([
      { credits: [], creditsCents: 0, costCents: 60_000, beforeCents: null },
    ])
  })

  it('has nothing to say with no fee in about a year, or one given back', () => {
    expect(feesOf(line('2025-10-01', 'ANNUAL FEE', 95))).toEqual([])
    expect(feesOf(line('2026-05-01', 'LATE FEE', 40))).toEqual([])
    expect(feesOf(FEE, line('2026-03-20', 'ANNUAL MEMBERSHIP FEE', -600))).toEqual([])
  })

  it('leads with the card that costs the most after its credits', () => {
    const club = line('2026-08-01', 'YEARLY CLUB FEE', 95, 'other')
    const fees = feesOf(club, FEE, line('2026-05-01', 'TRAVEL CREDIT', -700))
    expect(fees.map((fee) => [fee.accountName, fee.costCents])).toEqual([
      ['Acme Club Card', 9_500],
      ['Acme Travel Card', -10_000],
    ])
  })
})

describe('get_card_year_fees', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)
  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(() => ctx.db.end())
  beforeEach(() => resetData(ctx.db))

  it('reads only credit cards, and names each credit as the app does', async () => {
    const card = await insertBankAccount(ctx.db, { type: 'credit', subtype: 'credit card' })
    const checking = await insertBankAccount(ctx.db, { subtype: 'checking' })
    const add = (accountId: string, date: string, name: string, amountCents: number) =>
      insertBankTransaction(ctx.db, accountId, { date, name, amountCents })
    await add(card.accountId, '2026-03-01', 'ANNUAL MEMBERSHIP FEE', 55_000)
    await add(card.accountId, '2026-06-13', 'TRAVEL CREDIT $300/YEAR', -4_000)
    await add(checking.accountId, '2026-04-01', 'ANNUAL BOX FEE', 3_000)
    expect(await call('get_card_year_fees')).toMatchObject([
      {
        accountId: card.accountId,
        credits: [{ name: 'Travel Credit', totalCents: 4_000 }],
        costCents: 51_000,
      },
    ])
  })
})
