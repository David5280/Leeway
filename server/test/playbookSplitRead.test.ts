// The paycheck split as read from stored data: which cards and loans it pays,
// a card minimum due within the pay period, usual spending per paycheck, the
// emergency fund's needs (a $1,000 starter cushion first) and open goals. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Goal } from '../src/domain/goalProgress.js'
import {
  emergencyNeeds,
  everydayPerPaycheck,
  readSplitFacts,
  splitGoals,
  splitSetAsides,
  type SplitPeriod,
} from '../src/domain/playbook/splitFacts.js'
import { getSettings } from '../src/domain/settings.js'
import { convertBudget, convertCadence } from '../src/lib/periods.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'
import { withoutUuids } from './uuids.js'

describe('splitSetAsides', () => {
  it("gives each set-aside one paycheck's share and drops one that holds nothing", () => {
    const held = [
      { goalId: 'g1', name: 'Trip', color: '#000', amountCents: 26_000 },
      {
        goalId: 'f1',
        name: 'Tires',
        color: '#000',
        amountCents: 13_000,
        kind: 'sinking_fund' as const,
      },
      { goalId: 'g2', name: 'Bike', color: '#000', amountCents: 0 },
    ]
    const period = {
      setAsides: held,
      periodCadence: 'month' as const,
      payCadence: 'biweek' as const,
    }
    expect(splitSetAsides(period)).toEqual([
      {
        goalId: 'g1',
        name: 'Trip',
        amountCents: convertCadence(26_000, 'month', 'biweek'),
        kind: 'set_aside',
      },
      {
        goalId: 'f1',
        name: 'Tires',
        amountCents: convertCadence(13_000, 'month', 'biweek'),
        kind: 'sinking_fund',
      },
    ])
  })
})

describe('emergencyNeeds', () => {
  const fund = { savedCents: 50_000, monthlyEssentialsCents: 200_000, shortCents: 1_150_000 }
  const profile = {
    emergencyFund: fund as never,
    monthly: { essentialSpendingCents: 200_000 } as never,
    bills: { count: 0, monthlyCents: 0 },
  }

  it('measures the starter cushion and the target from the fund', () => {
    expect(emergencyNeeds(profile, 6, 'goal-fund', 100_000, true)).toEqual({
      goalId: 'goal-fund',
      starterShortCents: 50_000,
      shortCents: 1_150_000,
      homed: true,
    })
  })

  it('never asks less of the target than of the starter cushion', () => {
    const small = { ...profile, emergencyFund: { ...fund, shortCents: 10_000 } as never }
    expect(emergencyNeeds(small, 6, null, 100_000, true).shortCents).toBe(50_000)
  })

  it('never asks for a negative starter once a month is saved', () => {
    const rich = { ...profile, emergencyFund: { ...fund, savedCents: 900_000 } as never }
    expect(emergencyNeeds(rich, 6, null, 100_000, true).starterShortCents).toBe(0)
  })

  it('sizes the whole fund from essentials before the fund has a goal', () => {
    expect(emergencyNeeds({ ...profile, emergencyFund: null }, 6, null, 100_000, true)).toEqual({
      goalId: null,
      starterShortCents: 100_000,
      shortCents: 1_200_000,
      homed: true,
    })
  })

  it('asks for the starter cushion alone while essentials are unknown', () => {
    const unknown = {
      emergencyFund: null,
      monthly: { essentialSpendingCents: null } as never,
      bills: { count: 0, monthlyCents: 0 },
    }
    expect(emergencyNeeds(unknown, 6, null, 100_000, true)).toEqual({
      goalId: null,
      starterShortCents: 100_000,
      shortCents: 100_000,
      homed: true,
    })
  })
})

describe('splitGoals and everydayPerPaycheck', () => {
  const goal = (fields: Partial<Goal>) =>
    ({
      remainingCents: 10_000,
      status: 'in_progress',
      targetDate: null,
      emergencyMonths: null,
      ...fields,
    }) as Goal

  it('keeps open goals in the owner’s order, whatever is due first, and leaves out the fund and finished ones', () => {
    const goals = [
      goal({ id: 'g1', name: 'Bike' }),
      goal({ id: 'g2', name: 'Trip', targetDate: '2027-01-01', status: 'past_due' }),
      goal({ id: 'g3', name: 'Emergency fund' }),
      goal({ id: 'g4', name: 'Done', remainingCents: 0 }),
      goal({ id: 'g5', name: 'Paused', status: 'paused' as Goal['status'] }),
    ]
    expect(splitGoals(goals).map((one) => one.goalId)).toEqual(['g1', 'g2'])
  })

  it('spreads a month of everyday spending to each paycheck', () => {
    const spread = (everydaySpendingCents: number | null, interestCents: number | null) =>
      everydayPerPaycheck({ everydaySpendingCents, interestCents }, 'biweek')
    expect(spread(200_000, 9_000)).toEqual({
      everydayCents: convertCadence(200_000, 'month', 'biweek'),
      interestCents: convertCadence(9_000, 'month', 'biweek'),
    })
    expect(spread(null, null)).toEqual({ everydayCents: null, interestCents: 0 })
  })
})

// The test clock reads Tue, Nov 17, 2026. Pay comes every other Friday, the
// newest on Nov 13, so this pay period runs to Nov 26.
let ctx: Awaited<ReturnType<typeof createTestContext>>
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
})

/** Checking paid $2,100 every two weeks, with spending since September; its id. */
async function paidChecking(): Promise<string> {
  const { accountId } = await insertBankAccount(ctx.db, {
    subtype: 'checking',
    balanceCents: 300_000,
  })
  await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
  for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
    await insertBankTransaction(ctx.db, accountId, {
      date,
      name: 'ACME STORE',
      amountCents: 50_000,
    })
  }
  return accountId
}

/** A card owing $1,500 at 24.99%, with $40 due on Nov 20; its id. */
async function owingCard(): Promise<string> {
  const { accountId } = await insertBankAccount(ctx.db, {
    name: 'Acme Card',
    type: 'credit',
    subtype: 'credit card',
    balanceCents: 150_000,
    mask: '4321',
  })
  await ctx.db.query(
    `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date, minimum_payment_cents)
     VALUES ($1, 'credit', '2026-11-20', 4000)`,
    [accountId],
  )
  await call('update_account', { id: accountId, aprPercent: 24.99 })
  return accountId
}

describe('get_payday_playbook split', () => {
  it("splits the paycheck, paying the card's minimum and extra toward it", async () => {
    await paidChecking()
    const cardId = await owingCard()
    const { split } = await call('get_payday_playbook')
    expect(split?.paycheckCents).toBe(210_000)
    expect(split?.lines.find((line) => line.kind === 'debt')).toMatchObject({
      accountId: cardId,
      label: 'Test Acme Card',
      minimumCents: 4_000,
      dueDate: '2026-11-20',
    })
    // $3,000 in checking, $2,100 of it this pay period's paycheck: $900 carried in.
    expect(split?.carriedCents).toBe(90_000)
    const total = split!.lines.reduce((sum, line) => sum + line.amountCents, 0)
    expect(total).toBe(300_000)
    expect(withoutUuids(JSON.stringify(split))).not.toContain('4321')
  })

  it("moves the saving job's amount into savings, the one figure both read", async () => {
    await paidChecking()
    await owingCard()
    const { jobs, toSavings } = await call('get_payday_playbook')
    const saving = jobs.find((job) => job.kind === 'saving')
    expect(toSavings.cents).toBe(saving?.cents ?? 0)
    expect(toSavings.doneCents).toBe(saving?.doneCents ?? 0)
  })

  it('gives a bill its own line and takes it out of its budget, on a card or not', async () => {
    const checking = await paidChecking()
    const card = await owingCard()
    const { id } = await call('create_category', { name: 'Utilities', budgetCents: 40_000 })
    const essentials = async (accountId: string) => {
      await ctx.db.query('DELETE FROM bills')
      await ctx.db.query(
        `INSERT INTO bills (name, amount_cents, cadence, anchor_date, category_id, account_id)
         VALUES ('Internet', 10000, 'month', '2026-11-20', $1, $2)`,
        [id, accountId],
      )
      const { split } = await call('get_payday_playbook')
      return {
        bills: split!.lines.filter((line) => line.kind === 'bill').length,
        cents: split!.lines.find((line) => line.kind === 'essentials')!.amountCents,
      }
    }
    const budget = convertBudget(40_000, 'month', 'biweek')
    const planned = { bills: 1, cents: budget - convertCadence(10_000, 'month', 'biweek') }
    expect(await essentials(checking)).toEqual(planned)
    // The paycheck pays for it all the same, by the card's next payment.
    expect(await essentials(card)).toEqual(planned)
  })

  it('has no split while no pay is known', async () => {
    await insertBankAccount(ctx.db, { subtype: 'checking' })
    expect((await call('get_payday_playbook')).split).toBeNull()
  })
})

/** A pay period with a $2,100 paycheck and nothing else in it. */
const PERIOD: SplitPeriod = {
  plan: {
    paycheckCents: 210_000,
    periodStart: '2026-11-13',
    nextPayday: '2026-11-27',
    lines: [],
    billsCents: 0,
    setAsideCents: 0,
    everydayCents: 210_000,
    safeToSpendCents: 0,
    safePerDayCents: 0,
  },
  setAsides: [],
  periodCadence: 'month',
  payCadence: 'biweek',
}

describe('readSplitFacts', () => {
  const read = async (period: SplitPeriod) =>
    readSplitFacts(ctx.db, await getSettings(ctx.db), '2026-11-17', period)

  it('has nothing to split without a usual paycheck', async () => {
    expect(await read({ ...PERIOD, plan: { ...PERIOD.plan, paycheckCents: null } })).toBeNull()
  })

  it('has nothing to split before any spending history', async () => {
    expect(await read(PERIOD)).toBeNull()
  })
})

describe('get_payday_playbook split with everything in it', () => {
  it('reads bills, set-asides, the emergency fund, goals and a card with no rate', async () => {
    const checking = await paidChecking()
    await insertBankAccount(ctx.db, { name: 'Store Card', type: 'credit', balanceCents: 20_000 })
    await insertBankTransaction(ctx.db, checking, {
      date: '2026-10-25',
      name: 'CITY POWER',
      amountCents: 6_000,
    })
    await call('create_bill', {
      name: 'Power',
      amountCents: 6_000,
      cadence: 'month',
      anchorDate: '2026-11-25',
    })
    await call('add_sinking_fund', {
      name: 'Car insurance',
      amountCents: 60_000,
      cadence: 'year',
      dueDate: '2027-06-01',
    })
    await call('create_goal', { name: 'Emergency fund', targetCents: 500_000 })
    await call('create_goal', {
      name: 'Spring trip',
      targetCents: 100_000,
      targetDate: '2027-04-01',
    })
    const { split } = await call('get_payday_playbook')
    const kinds = split!.lines.map((line) => [line.kind, line.label])
    expect(kinds).toContainEqual(['bill', 'Power'])
    expect(kinds).toContainEqual(['set_aside', 'Car insurance'])
    expect(split!.lines.find((line) => line.kind === 'emergency_fund')?.goalId).toBeTruthy()
    // The card with no rate gets no extra and has nothing due, but still shows.
    expect(split!.lines.find((line) => line.label.includes('Store Card'))).toMatchObject({
      kind: 'debt',
      amountCents: 0,
      reason: 'Add its interest rate, and it can get extra too.',
    })
  })
})
