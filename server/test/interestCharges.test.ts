// What a card's latest statement cost in interest, read from its own
// transactions when its bank leaves that out: nothing for a card paid in full,
// the charge for one that was not, and unknown when it is too early to say.
// Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getAccount } from '../src/domain/accounts.js'
import { cardInterest } from '../src/domain/cardInterest.js'
import { INTEREST_CHARGE_CODE } from '../src/domain/liabilities/interestCharges.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const STATEMENT = '2026-11-20'
let ctx: Awaited<ReturnType<typeof createTestContext>>

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
})

/** What a test changes about its card: the bank's own word, the last sync, the charges and history. */
interface CardFacts {
  bankSaysCents?: number | null
  syncedOn?: string
  charges?: { date: string; cents: number; pending?: boolean }[]
  usedSince?: string
}

/** A card owing $1,000 at 24%, with a statement on Nov 20. */
async function billedCard(facts: CardFacts = {}) {
  const { bankSaysCents = null, syncedOn = '2026-12-01', charges = [] } = facts
  const { accountId } = await insertBankAccount(ctx.db, { type: 'credit', balanceCents: 100_000 })
  await ctx.db.query(
    `INSERT INTO account_liabilities (account_id, kind, last_statement_balance_cents,
       last_statement_date, apr_bps, interest_charged_cents, updated_at)
     VALUES ($1, 'credit', 90000, $2, 2400, $3, $4)`,
    [accountId, STATEMENT, bankSaysCents, syncedOn],
  )
  const date = facts.usedSince ?? '2026-09-01'
  await insertBankTransaction(ctx.db, accountId, { date, name: 'ACME', amountCents: 1_000 })
  for (const { cents, ...charge } of charges) {
    await insertBankTransaction(ctx.db, accountId, {
      ...charge,
      name: 'Purchase Interest Charge',
      amountCents: cents,
      detailed: INTEREST_CHARGE_CODE,
    })
  }
  const card = await getAccount(ctx.db, accountId)
  return {
    chargedCents: card.bankDetails!.interestChargedCents,
    monthlyCents: cardInterest(card)!.monthlyInterestCents,
  }
}

const COSTS_NOTHING = { chargedCents: 0, monthlyCents: 0 }
/** Unknown reads as carried: $1,000 at 24% is $20 a month. */
const UNKNOWN = { chargedCents: null, monthlyCents: 2_000 }

describe("interest read from a card's own transactions", () => {
  it('is nothing for a card no interest was charged on', async () => {
    expect(await billedCard()).toEqual(COSTS_NOTHING)
  })

  it.each(['2026-11-19', STATEMENT, '2026-11-23'])(
    'is the charge that came with the statement, posted %s',
    async (date) => {
      const charges = [{ date, cents: 1_850 }]
      expect(await billedCard({ charges })).toEqual({ chargedCents: 1_850, monthlyCents: 2_000 })
    },
  )

  it("leaves out the month before's charge and the next statement's", async () => {
    const charges = [
      { date: '2026-10-21', cents: 1_850 },
      { date: '2026-12-21', cents: 1_900 },
    ]
    expect(await billedCard({ charges })).toEqual(COSTS_NOTHING)
  })

  it('is nothing when the bank gave the charge back', async () => {
    const charges = [
      { date: STATEMENT, cents: 1_850 },
      { date: '2026-11-22', cents: -1_850 },
    ]
    expect(await billedCard({ charges })).toEqual(COSTS_NOTHING)
  })

  it('waits a few days for the charge on a card that was charged the month before', async () => {
    const charges = [{ date: '2026-10-21', cents: 1_850 }]
    expect(await billedCard({ charges, syncedOn: '2026-11-22' })).toEqual(UNKNOWN)
    // One paid in full the month before has no charge to wait for.
    expect(await billedCard({ syncedOn: '2026-11-22' })).toEqual(COSTS_NOTHING)
  })

  it('counts no pending charge', async () => {
    const charges = [{ date: STATEMENT, cents: 1_850, pending: true }]
    expect(await billedCard({ charges })).toEqual(COSTS_NOTHING)
  })

  it('is unknown for a card with less than a month of history', async () => {
    expect(await billedCard({ usedSince: '2026-11-02' })).toEqual(UNKNOWN)
  })

  it("takes the bank's own word first", async () => {
    expect(await billedCard({ bankSaysCents: 700 })).toMatchObject({ chargedCents: 700 })
    const charges = [{ date: STATEMENT, cents: 1_850 }]
    expect(await billedCard({ bankSaysCents: 0, charges })).toEqual(COSTS_NOTHING)
  })
})
