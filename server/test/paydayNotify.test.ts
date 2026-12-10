// The payday notification: the paycheck's plan gathered into four jobs, the
// words it is told in, and when it is news: once a payday's paycheck has
// landed, for the few days after it. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  jobsLine,
  paycheckIn,
  paydayCandidates,
  readPaydayCandidates,
} from '../src/domain/notifications/payday.js'
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  NOTIFICATION_KINDS,
} from '../src/domain/notifications/settings.js'
import { gatherCandidates } from '../src/domain/notifications/sources.js'
import { paycheckJobs } from '../src/domain/playbook/jobs.js'
import type { SplitKind } from '../src/domain/playbook/split.js'
import { getSettings } from '../src/domain/settings.js'
import { formatCents } from '../src/lib/money.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { createTestContext, insertBankAccount, resetData } from './helpers.js'

const format = { money: (cents: number) => formatCents(cents, 'USD', 'en-US') }

/** A split line of this kind and amount, and how much of it is done; the rest plays no part here. */
const line = (kind: SplitKind, amountCents: number, doneCents = 0) => ({
  kind,
  amountCents,
  doneCents,
})

const NO_PAYCHECK = { billsCents: 5_000, setAsideCents: 0, everydayCents: null }

describe('paycheckJobs', () => {
  it('gathers the split into bills, cards and loans, savings and spending, in that order', () => {
    const split = {
      lines: [
        line('fun', 10_000),
        line('bill', 120_000),
        line('essentials', 30_000),
        line('debt', 25_000),
        line('debt', 5_000),
        line('set_aside', 4_000),
        line('emergency_fund', 6_000),
        line('goal', 0),
        line('savings', 10_000),
      ],
    }
    expect(paycheckJobs(split, NO_PAYCHECK)).toEqual([
      { kind: 'bills', cents: 120_000, doneCents: 0 },
      { kind: 'debt', cents: 30_000, doneCents: 0 },
      { kind: 'saving', cents: 20_000, doneCents: 0 },
      { kind: 'spending', cents: 40_000, doneCents: 0 },
    ])
  })

  it('leaves out a job given nothing', () => {
    const split = { lines: [line('bill', 50_000), line('debt', 0), line('essentials', 9_000)] }
    expect(paycheckJobs(split, NO_PAYCHECK).map((job) => job.kind)).toEqual(['bills', 'spending'])
  })

  it('counts what is done: a step up to its amount, spending in full', () => {
    const split = {
      lines: [
        line('bill', 50_000, 50_000),
        line('bill', 20_000),
        line('debt', 10_000, 15_000), // paid past its amount
        line('emergency_fund', 8_000, 3_000),
        line('essentials', 30_000, 32_000), // spent past what was planned
        line('fun', 10_000, 4_000),
      ],
    }
    expect(paycheckJobs(split, NO_PAYCHECK)).toEqual([
      { kind: 'bills', cents: 70_000, doneCents: 50_000 },
      { kind: 'debt', cents: 10_000, doneCents: 10_000 },
      { kind: 'saving', cents: 8_000, doneCents: 3_000 },
      { kind: 'spending', cents: 40_000, doneCents: 36_000 },
    ])
  })

  it("tells the plan's bills, set-asides and everyday money without a split", () => {
    const plan = { billsCents: 80_000, setAsideCents: 7_000, everydayCents: 90_000 }
    expect(paycheckJobs(null, plan)).toEqual([
      { kind: 'bills', cents: 80_000, doneCents: 0 },
      { kind: 'saving', cents: 7_000, doneCents: 0 },
      { kind: 'spending', cents: 90_000, doneCents: 0 },
    ])
  })

  it('has no jobs without a usual paycheck', () => {
    expect(paycheckJobs(null, NO_PAYCHECK)).toEqual([])
  })
})

describe('the payday words', () => {
  it('names one job, two, or many as a list', () => {
    const bills = { kind: 'bills', cents: 120_000 } as const
    const debt = { kind: 'debt', cents: 30_000 } as const
    const spending = { kind: 'spending', cents: 56_000 } as const
    expect(jobsLine([bills], format)).toBe('$1,200 to bills')
    expect(jobsLine([bills, spending], format)).toBe('$1,200 to bills and $560 to spend')
    expect(jobsLine([bills, debt, spending], format)).toBe(
      '$1,200 to bills, $300 to cards and loans and $560 to spend',
    )
  })

  it('tells the plan once the paycheck is new, and keeps amounts off a locked screen', () => {
    const jobs = [{ kind: 'saving', cents: 20_000, doneCents: 0 }] as const
    expect(
      paydayCandidates({ lastPayday: '2026-11-13', justPaid: true, jobs: [...jobs] }, format),
    ).toEqual([
      {
        kind: 'payday',
        subject: 'payday:2026-11-13',
        title: 'Payday',
        message: 'Your paycheck is here. The plan: $200 to savings.',
        pushBody: 'Your paycheck is here. See the plan for it.',
        link: '/plan',
      },
    ])
  })

  it('points to the plan when the paycheck has no jobs yet', () => {
    const [news] = paydayCandidates({ lastPayday: '2026-11-13', justPaid: true, jobs: [] }, format)
    expect(news!.message).toBe('Your paycheck is here. See what it covers.')
  })

  it('says nothing once the paycheck is not new, or with no payday known', () => {
    expect(
      paydayCandidates({ lastPayday: '2026-11-13', justPaid: false, jobs: [] }, format),
    ).toEqual([])
    expect(paydayCandidates({ lastPayday: null, justPaid: true, jobs: [] }, format)).toEqual([])
  })
})

describe('paycheckIn', () => {
  it('waits for the paycheck, taking one that came a day or two early', () => {
    const landed = ['2026-11-13', '2026-11-25']
    expect(paycheckIn('2026-11-13', landed)).toBe(true)
    // Paid on Wednesday ahead of Thanksgiving for the Friday after.
    expect(paycheckIn('2026-11-27', landed)).toBe(true)
    expect(paycheckIn('2026-12-11', landed)).toBe(false)
  })

  it('takes a payday as it comes for pay entered by hand, with no paychecks to look for', () => {
    expect(paycheckIn('2026-11-13', [])).toBe(true)
  })
})

// The test clock is set per test. Pay comes every other Friday, the newest on Nov 13.
describe('the payday notification from stored data', () => {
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

  async function paid() {
    const { accountId } = await insertBankAccount(ctx.db, {
      subtype: 'checking',
      balanceCents: 300_000,
    })
    await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
  }

  async function news(day: string) {
    ctx.setNow(new Date(`${day}T18:00:00Z`))
    return readPaydayCandidates(ctx.db, await getSettings(ctx.db), day, ctx.now(), format)
  }

  it('tells a paycheck that just landed, as a check for the payday kind gathers it', async () => {
    await paid()
    ctx.setNow(new Date('2026-11-14T18:00:00Z'))
    const kinds = Object.fromEntries(NOTIFICATION_KINDS.map((kind) => [kind, kind === 'payday']))
    const found = await gatherCandidates(ctx, {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      kinds: kinds as typeof DEFAULT_NOTIFICATION_SETTINGS.kinds,
    })
    expect(found).toEqual([
      expect.objectContaining({ kind: 'payday', subject: 'payday:2026-11-13' }),
    ])
    expect(found[0]!.message).toMatch(/^Your paycheck is here\. /)
  })

  it('says nothing a few days after payday', async () => {
    await paid()
    expect(await news('2026-11-17')).toEqual([])
  })

  it('waits for a paycheck that has not landed on its payday', async () => {
    await paid()
    expect(await news('2026-11-27')).toEqual([])
  })

  it('says nothing while no pay is known', async () => {
    expect(await news('2026-11-14')).toEqual([])
  })
})
