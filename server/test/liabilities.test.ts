// Card and loan details from the bank (Plaid Liabilities): reading Plaid's
// answer, saving it on each sync, asking an older login to reconnect once,
// the owner's own rate and minimum winning, and a payment still owed.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { liabilitiesFailure, toBankLiabilities } from '../src/bank/plaidLiabilities.js'
import { BankError, type BankLiability } from '../src/bank/provider.js'
import type { AppContext } from '../src/context.js'
import { listAccounts, updateAccount } from '../src/domain/accounts.js'
import { getForecast } from '../src/domain/calendar/forecast.js'
import { billsBefore } from '../src/domain/billsAhead.js'
import { linkBank, listConnections, reconnected } from '../src/domain/connections.js'
import { listDebts } from '../src/domain/debts.js'
import { getSettings } from '../src/domain/settings.js'
import { paymentDue, paymentsDue, paymentsTotal } from '../src/domain/liabilities/cardDue.js'
import { statusAfter } from '../src/domain/sharing.js'
import { syncConnection } from '../src/domain/sync.js'
import { NO_DETAILS } from './bankDetails.js'
import { account, bankTx, FakeBank, newLink, page } from './fakeBank.js'
import { createTestContext, resetData } from './helpers.js'

let ctx: AppContext
let bank: FakeBank

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
  bank = new FakeBank()
  ctx.bank = bank
})

/** A card's details as the bank sends them; every test changes only what it is about. */
function cardDetails(fields: Partial<BankLiability> = {}): BankLiability {
  return {
    providerAccountId: 'acc-card',
    kind: 'credit',
    nextPaymentDueDate: '2026-12-05',
    minimumPaymentCents: 3_500,
    lastStatementBalanceCents: 120_000,
    lastStatementDate: '2026-11-10',
    lastPaymentCents: 50_000,
    lastPaymentDate: '2026-11-01',
    isOverdue: false,
    aprBps: 2_499,
    aprs: [{ type: 'purchase', aprBps: 2_499, balanceCents: 120_000, interestCents: 2_400 }],
    payoffDate: null,
    pastDueCents: null,
    ...fields,
  }
}

const card = async () => (await listAccounts(ctx.db)).find((a) => a.type === 'credit')!

describe("Plaid's answer in Leeway's terms", () => {
  it("reads a card's payment, statement and every rate, with its purchase APR as its rate", () => {
    const [read] = toBankLiabilities({
      liabilities: {
        credit: [
          {
            account_id: 'acc-card',
            aprs: [
              {
                apr_percentage: 0,
                apr_type: 'special',
                balance_subject_to_apr: 500,
                interest_charge_amount: 0,
              },
              {
                apr_percentage: 24.99,
                apr_type: 'purchase_apr',
                balance_subject_to_apr: 700.5,
                interest_charge_amount: 14.2,
              },
              {
                apr_percentage: 29.99,
                apr_type: 'unknown_apr',
                balance_subject_to_apr: null,
                interest_charge_amount: null,
              },
            ],
            is_overdue: false,
            last_payment_amount: 168.25,
            last_payment_date: '2026-11-01',
            last_statement_issue_date: '2026-11-10',
            last_statement_balance: 1200.5,
            minimum_payment_amount: 35,
            next_payment_due_date: '2026-12-05',
          },
          // Plaid may list one it cannot tie to an account; it is of no use here.
          { ...emptyCredit(), account_id: null },
        ],
      },
    })
    expect(read).toEqual({
      providerAccountId: 'acc-card',
      kind: 'credit',
      nextPaymentDueDate: '2026-12-05',
      minimumPaymentCents: 3_500,
      lastStatementBalanceCents: 120_050,
      lastStatementDate: '2026-11-10',
      lastPaymentCents: 16_825,
      lastPaymentDate: '2026-11-01',
      isOverdue: false,
      aprBps: 2_499,
      aprs: [
        { type: 'special', aprBps: 0, balanceCents: 50_000, interestCents: 0 },
        { type: 'purchase', aprBps: 2_499, balanceCents: 70_050, interestCents: 1_420 },
      ],
      payoffDate: null,
      pastDueCents: null,
    })
  })

  it("reads a student loan's rate and payoff, and a mortgage behind on payments as overdue", () => {
    const [student, mortgage] = toBankLiabilities({
      liabilities: {
        student: [
          {
            account_id: 'acc-student',
            interest_rate_percentage: 5.25,
            is_overdue: null,
            last_payment_amount: null,
            last_payment_date: null,
            last_statement_balance: 18_000,
            last_statement_issue_date: '2026-11-01',
            minimum_payment_amount: 210,
            next_payment_due_date: '2026-11-25',
            expected_payoff_date: '2034-05-25',
          },
        ],
        mortgage: [
          {
            account_id: 'acc-home',
            interest_rate: { percentage: 6.5 },
            last_payment_amount: 1_800,
            last_payment_date: '2026-10-01',
            maturity_date: '2054-06-01',
            next_monthly_payment: 1_800,
            next_payment_due_date: '2026-12-01',
            past_due_amount: 1_800,
          },
        ],
      },
    })
    expect(student).toMatchObject({ kind: 'student', aprBps: 525, payoffDate: '2034-05-25' })
    expect(mortgage).toMatchObject({
      kind: 'mortgage',
      minimumPaymentCents: 180_000,
      aprBps: 650,
      payoffDate: '2054-06-01',
      pastDueCents: 180_000,
      isOverdue: true,
    })
  })

  it('tells a login with nothing to describe from one that needs consent, and throws the rest', () => {
    expect(liabilitiesFailure('NO_LIABILITY_ACCOUNTS')).toEqual({ status: 'none' })
    expect(liabilitiesFailure('ADDITIONAL_CONSENT_REQUIRED')).toEqual({ status: 'needs_consent' })
    expect(liabilitiesFailure('ITEM_LOGIN_REQUIRED')).toBeNull()
    expect(liabilitiesFailure(null)).toBeNull()
  })
})

/** A credit row with nothing in it. */
function emptyCredit() {
  return {
    account_id: 'acc-other',
    aprs: null,
    is_overdue: null,
    last_payment_amount: null,
    last_payment_date: null,
    last_statement_issue_date: null,
    last_statement_balance: null,
    minimum_payment_amount: null,
    next_payment_due_date: null,
  }
}

describe('saving them on each sync', () => {
  beforeEach(() => {
    bank.accounts.push(account('acc-card', 'Sapphire', 'credit', 150_000))
  })

  it("keeps the bank's details on the card and uses its rate and minimum where the owner set none", async () => {
    bank.liabilities = { status: 'shared', liabilities: [cardDetails()] }
    await linkBank(ctx, newLink('public-1'))
    const sapphire = await card()
    expect(sapphire).toMatchObject({
      aprPercent: 24.99,
      aprFromBank: true,
      minimumPaymentCents: 3_500,
      minimumFromBank: true,
    })
    expect(sapphire.bankDetails).toMatchObject({
      nextPaymentDueDate: '2026-12-05',
      lastStatementBalanceCents: 120_000,
      interestChargedCents: 2_400,
      rates: [{ type: 'purchase', aprPercent: 24.99, balanceCents: 120_000, interestCents: 2_400 }],
    })
    expect((await listConnections(ctx.db))[0]!.liabilities).toBe('shared')
    expect((await listDebts(ctx.db)).debts[0]).toMatchObject({ aprBps: 2_499, minimumCents: 3_500 })

    // The owner's own figures win, and stay theirs when the bank's change.
    await updateAccount(ctx.db, sapphire.id, { aprPercent: 19.99, minimumPaymentCents: 5_000 })
    expect(await card()).toMatchObject({
      aprPercent: 19.99,
      aprFromBank: false,
      minimumPaymentCents: 5_000,
      minimumFromBank: false,
    })
    expect((await listDebts(ctx.db)).debts[0]).toMatchObject({ aprBps: 1_999, minimumCents: 5_000 })
  })

  it('replaces the details whole each sync, so a card the bank stops describing has none', async () => {
    bank.liabilities = { status: 'shared', liabilities: [cardDetails()] }
    const { connectionId } = await linkBank(ctx, newLink('public-1'))
    bank.liabilities = { status: 'none' }
    await syncConnection(ctx, connectionId)
    expect((await card()).bankDetails).toBeNull()
    expect((await listConnections(ctx.db))[0]!.liabilities).toBe('none')
  })

  it('asks an older login to reconnect once, and never again if the bank still says no', async () => {
    bank.liabilities = { status: 'needs_consent' }
    const { connectionId } = await linkBank(ctx, newLink('public-1'))
    const status = async () => (await listConnections(ctx.db))[0]!.liabilities
    expect(await status()).toBe('needs_consent')

    // Reconnecting asks Plaid for the consent; a sync right after reads the answer.
    await reconnected(ctx, connectionId)
    expect(await status()).toBe('unavailable')
    const reads = bank.liabilityReads
    await syncConnection(ctx, connectionId)
    expect(bank.liabilityReads).toBe(reads)
  })

  it('never asks to reconnect a bank that does not share them at all', async () => {
    bank.liabilities = { status: 'needs_consent' }
    bank.cardDetails.set(bank.institution.id!, false)
    const { connectionId } = await linkBank(ctx, newLink('public-1'))
    expect((await listConnections(ctx.db))[0]!.liabilities).toBe('unavailable')
    const reads = bank.liabilityReads
    await syncConnection(ctx, connectionId)
    expect(bank.liabilityReads).toBe(reads)
  })

  it('still asks when the bank is not named, so it cannot be checked', async () => {
    bank.liabilities = { status: 'needs_consent' }
    bank.institution = { id: null, name: null }
    const checked = vi.spyOn(bank, 'sharesCardDetails')
    await linkBank(ctx, newLink('public-1'))
    expect((await listConnections(ctx.db))[0]!.liabilities).toBe('needs_consent')
    expect(checked).not.toHaveBeenCalled()
  })

  it('still asks when the bank shares them, or cannot say', async () => {
    bank.liabilities = { status: 'needs_consent' }
    bank.cardDetails.set(bank.institution.id!, true)
    await linkBank(ctx, newLink('public-1'))
    expect((await listConnections(ctx.db))[0]!.liabilities).toBe('needs_consent')
    vi.spyOn(bank, 'sharesCardDetails').mockRejectedValueOnce(new BankError('Plaid is down'))
    await syncConnection(ctx, (await listConnections(ctx.db))[0]!.id)
    expect((await listConnections(ctx.db))[0]!.liabilities).toBe('needs_consent')
  })

  it('keeps the ask when the bank repaired the login by itself, which showed no ask', async () => {
    bank.liabilities = { status: 'needs_consent' }
    const { connectionId } = await linkBank(ctx, newLink('public-1'))
    await reconnected(ctx, connectionId, { inWindow: false })
    expect((await listConnections(ctx.db))[0]!.liabilities).toBe('needs_consent')
  })

  it('shares them once the owner reconnects and agrees', async () => {
    bank.liabilities = { status: 'needs_consent' }
    const { connectionId } = await linkBank(ctx, newLink('public-1'))
    bank.liabilities = { status: 'shared', liabilities: [cardDetails()] }
    await reconnected(ctx, connectionId)
    expect((await listConnections(ctx.db))[0]!.liabilities).toBe('shared')
    expect((await card()).bankDetails).not.toBeNull()
  })

  it('never fails a sync over them, and asks again next sync', async () => {
    vi.spyOn(bank, 'getLiabilities').mockRejectedValueOnce(new BankError('Plaid is down', true))
    const result = await linkBank(ctx, newLink('public-1'))
    expect(result.error).toBeNull()
    expect((await listConnections(ctx.db))[0]!.liabilities).toBeNull()
  })

  it('does not ask a login that has no card or loan', async () => {
    bank.accounts = bank.accounts.filter((a) => a.type !== 'credit')
    await linkBank(ctx, newLink('public-1'))
    expect(bank.liabilityReads).toBe(0)
  })
})

describe('a payment still owed', () => {
  const today = '2026-11-20'
  const owing = (details = {}, balanceCents: number | null = 90_000) => ({
    id: 'card-1',
    name: 'Sapphire',
    balanceCents,
    paymentPlans: [],
    bankDetails: {
      ...NO_DETAILS,
      nextPaymentDueDate: '2026-12-05',
      minimumPaymentCents: 3_500,
      lastStatementBalanceCents: 120_000,
      lastStatementDate: '2026-11-10',
      ...details,
    },
  })

  it('takes off what reached the card since the statement, by the larger of the two views', () => {
    expect(paymentDue(owing(), 1_000, today)).toEqual({
      accountId: 'card-1',
      name: 'Sapphire',
      dueDate: '2026-12-05',
      minimumCents: 2_500,
      statementCents: 119_000,
      overdue: false,
    })
    // The bank's own last payment, after the statement, counts when it is larger.
    const bankSaw = owing({ lastPaymentCents: 2_000, lastPaymentDate: '2026-11-15' })
    expect(paymentDue(bankSaw, 1_000, today)).toMatchObject({ minimumCents: 1_500 })
    // A payment before the statement went toward the one before.
    const earlier = owing({ lastPaymentCents: 2_000, lastPaymentDate: '2026-11-05' })
    expect(paymentDue(earlier, 0, today)).toMatchObject({ minimumCents: 3_500 })
  })

  it('owes nothing once the minimum is paid, or with no due date or minimum', () => {
    expect(paymentDue(owing(), 3_500, today)).toBeNull()
    expect(paymentDue(owing({ nextPaymentDueDate: null }), 0, today)).toBeNull()
    expect(paymentDue(owing({ minimumPaymentCents: 0 }), 0, today)).toBeNull()
    // Paid off since the statement, or overpaid: nothing owed, so never a bill.
    expect(paymentDue(owing({}, 0), 0, today)).toBeNull()
    expect(paymentDue(owing({}, -2_000), 0, today)).toBeNull()
    // A balance the bank does not give still goes by the statement.
    expect(paymentDue(owing({}, null), 0, today)).not.toBeNull()
  })

  it('is overdue past its due date, or when the bank says so', () => {
    expect(paymentDue(owing({ nextPaymentDueDate: '2026-11-15' }), 0, today)!.overdue).toBe(true)
    expect(paymentDue(owing({ isOverdue: true }), 0, today)!.overdue).toBe(true)
  })

  it("counts a card payment that reached the card here, pending too, but not a shop's refund", async () => {
    bank.accounts.push(account('acc-card', 'Sapphire', 'credit', 150_000))
    bank.liabilities = { status: 'shared', liabilities: [cardDetails({ lastPaymentCents: null })] }
    const toCard = { providerAccountId: 'acc-card', categoryPrimary: 'LOAN_PAYMENTS' }
    bank.pages = [
      page({
        added: [
          bankTx({
            ...toCard,
            name: 'Payment, thank you',
            amountCents: -1_000,
            date: '2026-11-12',
            categoryDetailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
          }),
          // Already gone from checking, so already paid toward the minimum.
          bankTx({
            ...toCard,
            name: 'Payment',
            amountCents: -500,
            date: '2026-11-19',
            pending: true,
          }),
          bankTx({
            name: 'Shop refund',
            amountCents: -2_000,
            date: '2026-11-13',
            providerAccountId: 'acc-card',
            categoryPrimary: 'GENERAL_MERCHANDISE',
          }),
        ],
      }),
    ]
    await linkBank(ctx, newLink('public-1'))
    const [due] = await paymentsDue(ctx.db, await listAccounts(ctx.db, false), today)
    expect(due).toMatchObject({ minimumCents: 2_000, statementCents: 118_500 })
  })

  it('shows in the weeks ahead on its due day, at its minimum and its statement', async () => {
    bank.accounts.push(account('acc-card', 'Sapphire', 'credit', 150_000))
    bank.liabilities = { status: 'shared', liabilities: [cardDetails()] }
    await linkBank(ctx, newLink('public-1'))
    const forecast = await getForecast(ctx.db, await getSettings(ctx.db), today)
    const items = forecast.weeks.flatMap((week) => week.items)
    expect(items.find((item) => item.type === 'bill')).toMatchObject({
      date: '2026-12-05',
      name: 'First Platypus Sapphire payment',
      amountCents: 3_500,
      statementCents: 120_000,
    })
  })

  it('leaves out a statement the bank does not give', async () => {
    bank.accounts.push(account('acc-card', 'Sapphire', 'credit', 150_000))
    bank.liabilities = {
      status: 'shared',
      liabilities: [cardDetails({ lastStatementBalanceCents: null })],
    }
    await linkBank(ctx, newLink('public-1'))
    const forecast = await getForecast(ctx.db, await getSettings(ctx.db), today)
    const payment = forecast.weeks
      .flatMap((week) => week.items)
      .find((item) => item.type === 'bill')
    expect(payment).toMatchObject({ date: '2026-12-05', amountCents: 3_500 })
    expect(payment).not.toHaveProperty('statementCents')
  })

  it("leaves a loan's payment to its bill, so the same money is not held back twice", async () => {
    bank.accounts.push(account('acc-student', 'Student loan', 'loan', 1_800_000))
    bank.liabilities = {
      status: 'shared',
      liabilities: [cardDetails({ providerAccountId: 'acc-student', kind: 'student', aprs: [] })],
    }
    await linkBank(ctx, newLink('public-1'))
    const accounts = await listAccounts(ctx.db, false)
    expect(accounts.find((a) => a.type === 'loan')!.bankDetails).toMatchObject({ kind: 'student' })
    expect(await paymentsDue(ctx.db, accounts, today)).toEqual([])
  })

  it('joins the bills due by payday, and adds up for a digest', () => {
    const due = paymentDue(owing({ isOverdue: true }), 0, today)!
    const later = { ...due, accountId: 'card-2', dueDate: '2026-12-20' }
    const items = billsBefore([], [due, later], '2026-12-11', today)
    expect(items).toEqual([
      {
        billId: null,
        accountId: 'card-1',
        name: 'Sapphire payment',
        dueDate: '2026-12-05',
        amountCents: 3_500,
        statementCents: 120_000,
        overdue: true,
      },
    ])
    expect(paymentsTotal(items)).toEqual({
      count: 1,
      minimumCents: 3_500,
      statementCents: 120_000,
      overdue: 1,
    })
  })
})

it('a status after the bank answers', () => {
  expect(statusAfter({ status: 'none' }, 'needs_consent')).toBe('none')
  expect(statusAfter({ status: 'needs_consent' }, null)).toBe('needs_consent')
  expect(statusAfter({ status: 'needs_consent' }, 'asked')).toBe('unavailable')
})
