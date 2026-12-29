// A charge after the owner said they cancelled: how it is told, and what is
// no such charge. Every amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { readCancelled } from '../src/domain/cancelled.js'
import { chargedAgainAlert } from '../src/domain/leaks/chargedAgain.js'
import { actionCaller } from './actionCaller.js'
import { everyday, leakFormat } from './fixtures/leaks.js'
import { createTestContext, insertBankTransaction, resetData } from './helpers.js'

const STREAMING = { primary: 'ENTERTAINMENT', detailed: 'ENTERTAINMENT_TV_AND_MOVIES' }
const MONTHS = ['2026-07-12', '2026-08-12', '2026-09-12', '2026-10-12']

describe('a charge after something was cancelled', () => {
  let ctx: AppContext & { setNow: (now: Date) => void }
  let accountId: string
  const { call } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(() => ctx.db.end())
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-10-20T18:00:00Z'))
    accountId = (await everyday(ctx.db)).accountId
    for (const date of MONTHS) await charge(date)
  })

  const charge = (date: string, amountCents = 1_800, name = 'HULU') =>
    insertBankTransaction(ctx.db, accountId, { date, name, amountCents, ...STREAMING })
  /** The owner cancels it on Oct 20, from what Leeway found. */
  async function cancel() {
    const [found] = await call('find_recurring')
    await call('dismiss_recurring', { key: found!.key, cancelled: true })
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  }
  const told = async () =>
    (await call('list_alerts')).filter((alert) => alert.kind === 'charged_again')

  it('is told with both days, and what to do', async () => {
    await cancel()
    expect(await told()).toEqual([])
    const id = await charge('2026-11-12')
    const [alert, ...more] = await told()
    expect(more).toEqual([])
    expect(alert).toMatchObject({
      ...{ severity: 'warning', accountId, amountCents: 1_800, date: '2026-11-12' },
      message:
        'Hulu charged you $18 on Nov 12, though you cancelled it on Oct 20. Ask for it back, and check that it is really cancelled.',
      charge: { id, merchant: 'Hulu' },
    })
    // Cancelled, so it is never suggested as a bill again.
    expect(await call('find_recurring')).toEqual([])
  })

  it('names no one when the merchant is not safe to name', () => {
    const paid = {
      ...{ id: 'again', date: '2026-11-12', name: 'PINE', merchantName: null, categoryId: null },
      ...{ amountCents: 1_800, providerCategoryPrimary: null, providerCategoryDetailed: null },
    }
    const place = { accountId: 'a', accountName: 'Card', merchant: null }
    const again = { charge: paid, cancelledOn: '2026-10-20' }
    expect(chargedAgainAlert(again, place, leakFormat).summary).toBe(
      'Something charged you $18 on Nov 12, though you cancelled it on Oct 20.',
    )
  })

  it('leaves out one still posting, one paid back, one long past and another price', async () => {
    await cancel()
    await charge('2026-10-23')
    expect(await told()).toEqual([])
    await charge('2026-11-10', 9_900)
    expect(await told()).toEqual([])
    await charge('2026-11-12')
    await charge('2026-11-14', -1_800)
    expect(await told()).toEqual([])
    await charge('2026-11-15', 1_900)
    expect(await told()).toHaveLength(1)
    ctx.setNow(new Date('2026-12-20T18:00:00Z'))
    expect(await told()).toEqual([])
  })

  it('says nothing of one only dismissed, or tracked as a bill again', async () => {
    const [found] = await call('find_recurring')
    await call('dismiss_recurring', { key: found!.key })
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
    await charge('2026-11-12')
    expect(await told()).toEqual([])
    expect((await readCancelled(ctx.db)).size).toBe(0)
  })

  it('stops once they take it up again', async () => {
    await cancel()
    await charge('2026-11-12')
    expect(await told()).toHaveLength(1)
    await call('create_bill', {
      ...{ name: 'Streaming', matchPattern: 'hulu', amountCents: 1_800 },
      ...{ cadence: 'month', anchorDate: '2026-12-12', kind: 'subscription' },
    })
    expect(await told()).toEqual([])
  })

  it('watches a tracked bill they cancelled, when it finds its payments by name', async () => {
    const fields = { amountCents: 1_800, cadence: 'month' as const, anchorDate: '2026-11-12' }
    const bill = await call('create_bill', {
      ...fields,
      name: 'TV',
      matchPattern: 'hulu',
    })
    const unnamed = await call('create_bill', { ...fields, name: 'Club' })
    expect(await call('delete_bill', { id: bill.id, cancelled: true })).toEqual({
      ...{ deleted: bill.id, watching: true },
    })
    expect(await call('delete_bill', { id: unnamed.id, cancelled: true })).toMatchObject({
      watching: false,
    })
    expect((await call('list_bills')).bills).toEqual([])
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
    await charge('2026-11-12')
    expect(await told()).toHaveLength(1)
  })
})
