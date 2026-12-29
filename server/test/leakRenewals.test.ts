// The heads up before a yearly charge comes back: how it is worded, when it
// shows, what it leaves out, and hiding one. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { renewalAlert } from '../src/domain/leaks/renewalAlert.js'
import type { DueRenewal } from '../src/domain/leaks/renewals.js'
import { refreshInbox } from '../src/domain/notifications/notifier.js'
import { actionCaller } from './actionCaller.js'
import { everyday, leakFormat } from './fixtures/leaks.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'
import { withoutUuids } from './uuids.js'

describe('the words', () => {
  const place = { accountId: 'card', accountName: 'Card', merchant: 'Acme Club' }
  const renewal = (
    before: DueRenewal['before'],
    creditsCents: number | null = null,
  ): DueRenewal => ({
    charge: {
      id: 'last',
      date: '2026-03-01',
      name: 'ACME CLUB ANNUAL MEMBERSHIP',
      merchantName: null,
      amountCents: 13_000,
      categoryId: null,
      providerCategoryPrimary: null,
      providerCategoryDetailed: null,
    },
    dueDate: '2027-03-01',
    before,
    creditsCents,
  })

  it('say when it is likely, how the price moved, and that there is time', () => {
    const alert = renewalAlert(renewal({ id: 'first', amountCents: 12_000 }), place, leakFormat)
    expect(alert.message).toBe(
      'Acme Club is likely due again around Mar 1: $130 last time, up from $120. Put money aside for it, or cancel before then.',
    )
    expect(alert.summary).toBe('Acme Club is likely due again around Mar 1, $130 last time.')
    expect(alert).toMatchObject({
      kind: 'renewal',
      severity: 'info',
      accountId: 'card',
      amountCents: 13_000,
      date: '2027-03-01',
      charge: { id: 'last', merchant: 'Acme Club', previousCents: 12_000, previousId: 'first' },
    })
  })

  it('say when it came down, and only last time’s price when it held or is all there is', () => {
    const down = renewalAlert(renewal({ id: 'first', amountCents: 15_000 }), place, leakFormat)
    expect(down.message).toContain(': $130 last time, down from $150. Put')
    const held = renewalAlert(renewal({ id: 'first', amountCents: 13_000 }), place, leakFormat)
    expect(held.message).toContain(': $130 last time. Put')
    const alone = renewalAlert(renewal(null), place, leakFormat)
    expect(alone.message).toBe(held.message)
    expect(alone.charge).toMatchObject({ previousCents: null, previousId: null })
  })

  it('name no one when the charge may be a person’s', () => {
    const unnamed = renewalAlert(renewal(null), { ...place, merchant: null }, leakFormat)
    expect(unnamed.summary).toBe(
      'A yearly charge is likely due again around Mar 1, $130 last time.',
    )
  })
})

describe('the words for a card’s yearly fee', () => {
  const said = (creditsCents: number) => {
    const card = { accountId: 'card', accountName: 'Card', merchant: null }
    const charge = {
      ...{ id: 'last', date: '2026-03-01', name: 'ANNUAL MEMBERSHIP FEE', merchantName: null },
      ...{ amountCents: 13_000, categoryId: null },
      ...{ providerCategoryPrimary: null, providerCategoryDetailed: null },
    }
    const renewal = { charge, dueDate: '2027-03-01', before: null, creditsCents }
    return renewalAlert(renewal, card, leakFormat)
  }

  it('weigh it against the credits, while there is time to change cards', () => {
    expect(said(5_000).message).toBe(
      "A card's yearly fee is likely due again around Mar 1: $130 last time. It gave back $50 in credits since. If its perks aren't worth the rest, ask the bank before then about a card with no yearly fee.",
    )
    expect(said(0).message).toContain("last time. If its perks aren't worth that, ask the bank")
  })

  it('ask for nothing once the credits covered it', () => {
    expect(said(13_000).message).toContain("last time. The card's credits since then covered it.")
  })
})

describe('a yearly charge about to come back', () => {
  let ctx: AppContext & { setNow: (now: Date) => void }
  let accountId: string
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
    accountId = (await everyday(ctx.db)).accountId
  })

  /** The club's membership on this day, as the bank wrote it. */
  const membership = (date: string, amountCents: number) =>
    insertBankTransaction(ctx.db, accountId, {
      date,
      name: 'ACME CLUB ANNUAL MEMBERSHIP 4417',
      amountCents,
    })

  const renewals = async () =>
    (await call('list_alerts')).filter((alert) => alert.kind === 'renewal')

  it('shows a month before, with the price the year before, and never a mask', async () => {
    const before = await membership('2024-12-16', 12_000)
    const last = await membership('2025-12-17', 13_000)
    const [alert, ...more] = await renewals()
    expect(more).toEqual([])
    expect(alert).toMatchObject({
      accountId,
      amountCents: 13_000,
      date: '2026-12-17',
      charge: { id: last, previousCents: 12_000, previousId: before },
    })
    expect(alert!.message).toContain('around Dec 17')
    expect(withoutUuids(JSON.stringify(alert))).not.toContain('4417')
  })

  it('says what a card gave back since its fee', async () => {
    const { accountId: card } = await insertBankAccount(ctx.db, { type: 'credit' })
    const add = (date: string, name: string, amountCents: number) =>
      insertBankTransaction(ctx.db, card, { date, name, amountCents })
    await add('2025-12-10', 'ANNUAL MEMBERSHIP FEE', 13_000)
    await add('2026-04-01', 'TRAVEL CREDIT', -5_000)
    const [fee, ...more] = await renewals()
    expect(more).toEqual([])
    expect(fee!.message).toContain('It gave back $50 in credits since.')
  })

  it('waits until a month before, and goes once the day has passed', async () => {
    await membership('2025-12-17', 13_000)
    ctx.setNow(new Date('2026-11-16T18:00:00Z'))
    expect(await renewals()).toEqual([])
    ctx.setNow(new Date('2026-12-17T18:00:00Z'))
    expect(await renewals()).toHaveLength(1)
    ctx.setNow(new Date('2026-12-18T18:00:00Z'))
    expect(await renewals()).toEqual([])
  })

  it('goes once the charge has come back', async () => {
    await membership('2025-12-01', 13_000)
    expect(await renewals()).toHaveLength(1)
    await membership('2026-11-16', 13_500)
    expect(await renewals()).toEqual([])
  })

  it('says nothing of the year before when two charges could be it', async () => {
    await membership('2024-12-10', 12_000)
    await membership('2024-12-16', 4_000)
    await membership('2025-12-17', 13_000)
    expect((await renewals())[0]!.charge!.previousCents).toBeNull()
  })

  it('lists the soonest first', async () => {
    await membership('2025-12-15', 13_000)
    await insertBankTransaction(ctx.db, accountId, {
      date: '2025-11-28',
      name: 'STATE FARM INSURANCE',
      amountCents: 64_000,
    })
    expect((await renewals()).map((alert) => alert.date)).toEqual(['2026-11-28', '2026-12-15'])
  })

  it('leaves out one the owner already put away as a cost to save for', async () => {
    await membership('2025-12-17', 13_000)
    const { suggestions } = await call('list_sinking_funds')
    await call('dismiss_sinking_fund', { key: suggestions[0]!.key })
    expect(await renewals()).toEqual([])
  })

  it('is left out when only other accounts are asked for', async () => {
    await membership('2025-12-17', 13_000)
    const other = await everyday(ctx.db)
    const alerts = await call('list_alerts', { accountIds: [other.accountId] })
    expect(alerts).toEqual([])
  })

  it('reaches the inbox once, naming nothing on a locked screen, and hides from Home for good', async () => {
    const chargeId = await membership('2025-12-17', 13_000)
    await refreshInbox(ctx)
    await refreshInbox(ctx)
    const { rows } = await ctx.db.query(
      `SELECT subject, title FROM notifications WHERE kind = 'renewal'`,
    )
    expect(rows).toEqual([{ subject: `charge:${chargeId}`, title: 'Yearly charge coming' }])

    await call('hide_home_alert', { kind: 'renewal', accountId, chargeId })
    ctx.setNow(new Date('2026-11-25T18:00:00Z'))
    expect(await call('list_home_alerts')).toMatchObject({ alerts: [], hidden: 1 })
  })
})
