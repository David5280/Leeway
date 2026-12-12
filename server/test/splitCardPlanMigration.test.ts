// The migration that moves the card plan stored as "fastest" to its new name,
// "split" (053), in the owner's settings and in every paycheck split kept with
// it, and leaves every other choice as it was.

import { readFile } from 'node:fs/promises'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { getSettings } from '../src/domain/settings.js'
import { createTestContext, resetData } from './helpers.js'

const MIGRATION = new URL('../migrations/053_split_card_plan.sql', import.meta.url)

let ctx: AppContext

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
})

/** Stores the owner's settings and one kept split, each with this card plan. */
async function store(cardPlan: string): Promise<void> {
  await ctx.db.query(
    `INSERT INTO settings (id, data) VALUES (true, $1)
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
    [{ savingsPlan: { cardPlan, payoffOrder: 'balance' } }],
  )
  await ctx.db.query(
    `INSERT INTO paycheck_plans (period_start, next_payday, split) VALUES ('2026-11-13', '2026-11-27', $1)`,
    [{ cardPlan, paycheckCents: 100_000 }],
  )
}

/** The card plans stored after the migration: the settings', then the kept split's. */
async function migrated(): Promise<[string, string]> {
  await ctx.db.query(await readFile(MIGRATION, 'utf8'))
  const settings = await getSettings(ctx.db)
  const { rows } = await ctx.db.query<{ cardPlan: string }>(
    `SELECT split ->> 'cardPlan' AS "cardPlan" FROM paycheck_plans`,
  )
  return [settings.savingsPlan.cardPlan, rows[0]!.cardPlan]
}

describe('053_split_card_plan', () => {
  it('renames fastest to split, keeping the other choices', async () => {
    await store('fastest')
    expect(await migrated()).toEqual(['split', 'split'])
    expect((await getSettings(ctx.db)).savingsPlan.payoffOrder).toBe('balance')
  })

  it('leaves any other card plan as it was', async () => {
    await store('statement')
    expect(await migrated()).toEqual(['statement', 'statement'])
  })
})
