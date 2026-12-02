// The paycheck split as read from stored data: which cards and loans it pays,
// a card minimum due within the pay period, usual spending per paycheck, the
// emergency fund's needs and open goals. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Account } from '../src/domain/accounts.js'
import type { Goal } from '../src/domain/goalProgress.js'
import {
  emergencyNeeds,
  everydayPerPaycheck,
  minimumDue,
  readSplitFacts,
  splitDebt,
  splitGoals,
  splitSetAsides,
  type SplitPeriod,
} from '../src/domain/playbook/splitFacts.js'
import { getSettings } from '../src/domain/settings.js'
import { convertCadence } from '../src/lib/periods.js'
import { actionCaller } from './actionCaller.js'
import { NO_DETAILS } from './bankDetails.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

/** A card owing $1,000 whose bank says $35 is due on the date given. */
const card = (dueDate: string | null, balanceCents: number | null = 100_000) =>
  ({
    balanceCents,
    bankDetails: { ...NO_DETAILS, nextPaymentDueDate: dueDate, minimumPaymentCents: 3_500 },
  }) as Account

describe('minimumDue', () => {
  const due = (account: Account) => minimumDue(account, '2026-11-13', '2026-11-27')

  it('counts a minimum due within the pay period', () => {
    expect(due(card('2026-11-13'))).toEqual({ minimumDueCents: 3_500, dueDate: '2026-11-13' })
    expect(due(card('2026-11-26'))).toEqual({ minimumDueCents: 3_500, dueDate: '2026-11-26' })
    expect(due(card('2026-11-20', null)).minimumDueCents).toBe(3_500)
  })

  it('leaves out one due before the period, on payday or later, paid off or with no minimum', () => {
    const none = { minimumDueCents: 0, dueDate: null }
    expect(due(card('2026-11-12'))).toEqual(none)
    expect(due(card('2026-11-27'))).toEqual(none)
    expect(due(card(null))).toEqual(none)
    expect(due(card('2026-11-20', 0))).toEqual(none)
    const noMinimum = card('2026-11-20')
    noMinimum.bankDetails!.minimumPaymentCents = null
    expect(due(noMinimum)).toEqual(none)
    const loan = card('2026-11-20')
    loan.bankDetails!.kind = 'student'
    expect(due(loan)).toEqual(none)
    expect(due({ balanceCents: 100_000, bankDetails: null } as Account)).toEqual(none)
  })
})

describe('splitDebt', () => {
  it('reads a balance the bank has not sent as nothing owed', () => {
    const account = { ...card('2026-11-20', null), id: 'c1', name: 'Acme Card' } as Account
    expect(splitDebt(account, 2499, '2026-11-13', '2026-11-27')).toEqual({
      accountId: 'c1',
      name: 'Acme Card',
      balanceCents: 0,
      aprBps: 2499,
      minimumDueCents: 3_500,
      dueDate: '2026-11-20',
    })
  })
})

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
    expect(emergencyNeeds(profile, 6, 'goal-fund')).toEqual({
      goalId: 'goal-fund',
      starterShortCents: 150_000,
      shortCents: 1_150_000,
    })
  })

  it('never asks for a negative starter once a month is saved', () => {
    const rich = { ...profile, emergencyFund: { ...fund, savedCents: 900_000 } as never }
    expect(emergencyNeeds(rich, 6, null)?.starterShortCents).toBe(0)
  })

  it('sizes the whole fund from essentials before any savings account', () => {
    expect(emergencyNeeds({ ...profile, emergencyFund: null }, 6, null)).toEqual({
      goalId: null,
      starterShortCents: 200_000,
      shortCents: 1_200_000,
    })
  })

  it('cannot size the fund while essentials are unknown', () => {
    const unknown = {
      emergencyFund: null,
      monthly: { essentialSpendingCents: null } as never,
      bills: { count: 0, monthlyCents: 0 },
    }
    expect(emergencyNeeds(unknown, 6, null)).toBeNull()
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

  it('keeps open goals, most pressing first, and leaves out the fund and finished ones', () => {
    const goals = [
      goal({ id: 'g1', name: 'Bike' }),
      goal({ id: 'g2', name: 'Trip', targetDate: '2027-01-01', status: 'past_due' }),
      goal({ id: 'g3', name: 'Emergency fund' }),
      goal({ id: 'g4', name: 'Done', remainingCents: 0 }),
      goal({ id: 'g5', name: 'Paused', status: 'paused' as Goal['status'] }),
    ]
    expect(splitGoals(goals).map((one) => one.goalId)).toEqual(['g2', 'g1'])
  })

  it('spreads a month of spending beyond bills to each paycheck', () => {
    expect(everydayPerPaycheck({ spendingCents: 260_000 }, 60_000, 'biweek')).toBe(
      convertCadence(200_000, 'month', 'biweek'),
    )
    expect(everydayPerPaycheck({ spendingCents: 10_000 }, 60_000, 'biweek')).toBe(0)
    expect(everydayPerPaycheck({ spendingCents: null }, 60_000, 'biweek')).toBeNull()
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
    const total = split!.lines.reduce((sum, line) => sum + line.amountCents, 0)
    expect(total).toBe(210_000)
    expect(JSON.stringify(split)).not.toContain('4321')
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
    // The card with no rate gets no extra and has nothing due, so it is left out.
    expect(kinds.some(([, label]) => String(label).includes('Store Card'))).toBe(false)
  })
})
