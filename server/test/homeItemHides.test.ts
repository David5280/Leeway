// Hiding a Heads up row that is not an account alert (a bank, a budget,
// transactions to sort) from the home screen: kept by its key for a day, then
// shown again; hiding again starts the day over; spent hides are dropped.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { findAction } from '../src/actions/index.js'
import { DAY_MS, HOUR_MS } from '../src/lib/time.js'
import { agentTools } from '../src/mcp/server.js'
import { actionCaller } from './actionCaller.js'
import { createTestContext, resetData } from './helpers.js'

const NOW = new Date('2026-11-17T18:00:00Z')
const at = (ms: number) => new Date(NOW.getTime() + ms)

let ctx: Awaited<ReturnType<typeof createTestContext>>
const { call, callError } = actionCaller(() => ctx)

beforeAll(async () => {
  ctx = await createTestContext({ now: NOW })
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
  ctx.setNow(NOW)
})

/** The row keys home has hidden now. */
const hidden = async () => (await call('list_home_alerts')).hiddenItems

/** How many hides the table keeps, spent or not. */
const kept = async () =>
  (await ctx.db.query<{ n: number }>('SELECT count(*)::int AS n FROM home_item_hides')).rows[0]!.n

describe('hiding a Heads up row from home', () => {
  it('keeps a row away for a day, then shows it again', async () => {
    expect(await call('hide_home_item', { key: 'uncategorized' })).toEqual({ hidden: true })
    await call('hide_home_item', { key: 'cat-1-over' })
    expect(await hidden()).toEqual(['cat-1-over', 'uncategorized'])
    ctx.setNow(at(DAY_MS - HOUR_MS))
    expect(await hidden()).toEqual(['cat-1-over', 'uncategorized'])
    ctx.setNow(at(DAY_MS + HOUR_MS))
    expect(await hidden()).toEqual([])
  })

  it('starts the day over when a row is hidden again, and drops spent hides', async () => {
    await call('hide_home_item', { key: 'uncategorized' })
    await call('hide_home_item', { key: 'bank-1' })
    ctx.setNow(at(DAY_MS + HOUR_MS))
    await call('hide_home_item', { key: 'uncategorized' })
    expect(await hidden()).toEqual(['uncategorized'])
    // The bank's hide had run its day, so it went when the next hide came.
    expect(await kept()).toBe(1)
  })

  it('refuses a key the home screen would never give', async () => {
    for (const key of ['', 'Upper', 'has space', 'x'.repeat(101)]) {
      expect((await callError('hide_home_item', { key })).status).toBe(400)
    }
    expect(await kept()).toBe(0)
  })

  it('is the owner in the app only', () => {
    expect(findAction('hide_home_item')).toMatchObject({ surface: 'app', scope: 'write' })
    expect(agentTools('write').map((tool) => tool.name)).not.toContain('hide_home_item')
  })
})
