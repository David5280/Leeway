// The migration that gives bills tracked before Leeway read a charge's kind
// from the bank's category (047) the kind tracking them today would: the
// bank's usual category decides when it is sure, and nothing else changes.
// Every name and amount is made up.

import { readFile } from 'node:fs/promises'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const MIGRATION = new URL('../migrations/047_bill_kinds_from_bank.sql', import.meta.url)

let ctx: AppContext
let accountId: string

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
  ;({ accountId } = await insertBankAccount(ctx.db, { type: 'credit' }))
})

/** A monthly bill stored as `fields` say, tracked in November unless they say when. */
async function insertBill(
  name: string,
  kind: 'bill' | 'subscription',
  fields: { trackedOn?: string; reads?: 'bank_text' | 'shown_name' } = {},
): Promise<void> {
  await ctx.db.query(
    `INSERT INTO bills (name, kind, amount_cents, cadence, anchor_date, match_pattern, reads, created_at)
     VALUES ($1, $2, 1500, 'month', '2026-11-20', lower($1), $3, $4)`,
    [name, kind, fields.reads ?? 'bank_text', fields.trackedOn ?? '2026-11-23'],
  )
}

/** Charges from a merchant, the bank filing each under `codes` in turn. */
async function charged(name: string, codes: string[]): Promise<void> {
  for (const [i, detailed] of codes.entries()) {
    await insertBankTransaction(ctx.db, accountId, {
      date: `2026-1${i}-20`,
      name: `${name.toUpperCase()} 800-555-0100`,
      amountCents: 1500 + i,
      detailed,
    })
  }
}

async function runMigration(): Promise<void> {
  await ctx.db.query(await readFile(MIGRATION, 'utf8'))
}

async function kinds(): Promise<Record<string, string>> {
  const { rows } = await ctx.db.query<{ name: string; kind: string }>(
    'SELECT name, kind FROM bills ORDER BY name',
  )
  return Object.fromEntries(rows.map(({ name, kind }) => [name, kind]))
}

describe('047_bill_kinds_from_bank', () => {
  it('makes streaming a subscription and a loan payment a bill, by the bank category most charges carry', async () => {
    await insertBill('Streamflix', 'bill')
    await charged('Streamflix', ['ENTERTAINMENT_TV_AND_MOVIES', 'ENTERTAINMENT_TV_AND_MOVIES'])
    // A bill that reads shown names is sorted too: the bank's text holds them.
    await insertBill('Songcast', 'bill', { reads: 'shown_name' })
    await charged('Songcast', ['ENTERTAINMENT_MUSIC_AND_AUDIO'])
    await insertBill('Paylater', 'subscription')
    await charged('Paylater', [
      'LOAN_PAYMENTS_OTHER_PAYMENT',
      'LOAN_PAYMENTS_OTHER_PAYMENT',
      'GENERAL_MERCHANDISE',
    ])
    await runMigration()
    expect(await kinds()).toEqual({
      Paylater: 'bill',
      Songcast: 'subscription',
      Streamflix: 'subscription',
    })
  })

  it('keeps the kind of a bill the bank files elsewhere or has no charges for', async () => {
    await insertBill('Iron Gym', 'bill')
    await charged('Iron Gym', ['PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS'])
    await insertBill('Tunebox', 'bill')
    await runMigration()
    expect(await kinds()).toEqual({ 'Iron Gym': 'bill', Tunebox: 'bill' })
  })

  it('leaves a bill tracked since the bank category was read, as the owner chose it', async () => {
    await insertBill('Streamflix', 'bill', { trackedOn: '2026-12-08' })
    await charged('Streamflix', ['ENTERTAINMENT_TV_AND_MOVIES'])
    await runMigration()
    expect(await kinds()).toEqual({ Streamflix: 'bill' })
  })

  it('changes nothing when run again', async () => {
    await insertBill('Streamflix', 'bill')
    await charged('Streamflix', ['ENTERTAINMENT_TV_AND_MOVIES'])
    await runMigration()
    await runMigration()
    expect(await kinds()).toEqual({ Streamflix: 'subscription' })
  })
})
