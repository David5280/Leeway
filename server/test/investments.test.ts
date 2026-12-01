// What investment and retirement accounts hold (Plaid Investments): reading
// Plaid's answer, saving it on each sync, asking an older login to reconnect
// once, and adding it up for the owner and Ask Leeway.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { investmentKind, investmentsFailure, toBankHoldings } from '../src/bank/plaidInvestments.js'
import { PlaidProvider } from '../src/bank/plaid.js'
import {
  BankError,
  type BankHolding,
  type BankInvestmentTransaction,
} from '../src/bank/provider.js'
import type { AppContext } from '../src/context.js'
import { listAccounts, updateAccount } from '../src/domain/accounts.js'
import { linkBank, listConnections, reconnected } from '../src/domain/connections.js'
import { loadInvestments } from '../src/domain/investments/read.js'
import { tradeWindow } from '../src/domain/investments/store.js'
import {
  gainOf,
  investmentsTotals,
  yearActivity,
  type InvestmentActivity,
} from '../src/domain/investments/summary.js'
import { profileDigest } from '../src/domain/profile/digest.js'
import { syncConnection } from '../src/domain/sync.js'
import { account, FakeBank, newLink } from './fakeBank.js'
import { dollars, emptyProfile } from './fixtures/profile.js'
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

/** The day the test context's clock reads. */
const TODAY = '2026-11-17'

function holding(fields: Partial<BankHolding> = {}): BankHolding {
  return {
    providerAccountId: 'acc-brokerage',
    securityId: 'sec-index',
    name: 'Total Market Index',
    ticker: 'VTI',
    securityType: 'etf',
    quantity: 10.5,
    valueCents: 300_000,
    costBasisCents: 250_000,
    ...fields,
  }
}

let trades = 0
function trade(fields: Partial<BankInvestmentTransaction> = {}): BankInvestmentTransaction {
  trades += 1
  return {
    providerTransactionId: `itx-${trades}`,
    providerAccountId: 'acc-brokerage',
    date: '2026-11-01',
    name: 'Buy Total Market Index',
    kind: 'buy',
    securityName: 'Total Market Index',
    ticker: 'VTI',
    quantity: 1,
    amountCents: 28_000,
    feesCents: null,
    ...fields,
  }
}

/** An activity row as summaries read it, from a trade. */
const activity = (fields: Partial<BankInvestmentTransaction>): InvestmentActivity => {
  const { providerTransactionId: _id, providerAccountId: _account, ...row } = trade(fields)
  return row
}

describe("Plaid's answer in Leeway's terms", () => {
  it('names each holding from its security, and reads a missing cost as unknown', () => {
    const [read] = toBankHoldings({
      holdings: [
        {
          account_id: 'a1',
          security_id: 's1',
          institution_value: 1234.56,
          cost_basis: null,
          quantity: 3,
        },
      ],
      securities: [{ security_id: 's1', name: null, ticker_symbol: 'AAPL', type: 'equity' }],
    })
    expect(read).toEqual({
      providerAccountId: 'a1',
      securityId: 's1',
      name: 'AAPL',
      ticker: 'AAPL',
      securityType: 'equity',
      quantity: 3,
      valueCents: 123_456,
      costBasisCents: null,
    })
  })

  it("turns Plaid's type and subtype into one plain kind", () => {
    expect(investmentKind('buy', 'buy')).toBe('buy')
    expect(investmentKind('cash', 'qualified dividend')).toBe('dividend')
    expect(investmentKind('cash', 'long-term capital gain')).toBe('dividend')
    expect(investmentKind('cash', 'interest receivable')).toBe('interest')
    expect(investmentKind('cash', 'contribution')).toBe('contribution')
    expect(investmentKind('cash', 'distribution')).toBe('withdrawal')
    expect(investmentKind('cash', 'account fee')).toBe('fee')
    expect(investmentKind('cash', null)).toBe('other')
    expect(investmentKind('cancel', null)).toBe('other')
  })

  it('tells a login with nothing to read from one that needs consent, and throws the rest', () => {
    expect(investmentsFailure('NO_INVESTMENT_ACCOUNTS')).toEqual({ status: 'none' })
    expect(investmentsFailure('ADDITIONAL_CONSENT_REQUIRED')).toEqual({ status: 'needs_consent' })
    expect(investmentsFailure('PRODUCT_NOT_READY')).toBeNull()
    expect(investmentsFailure(null)).toBeNull()
  })

  it('reads every page of trades, and stops at an empty page', async () => {
    const offsets: number[] = []
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { options?: { offset: number } }
      if (url.endsWith('/investments/holdings/get')) {
        return Response.json({ holdings: [], securities: [] })
      }
      const offset = body.options!.offset
      offsets.push(offset)
      // Plaid says there are 3, sends 2, then (as if one was cancelled) none.
      const rows = offset === 0 ? [plaidTrade('t1'), plaidTrade('t2')] : []
      return Response.json({
        investment_transactions: rows,
        securities: [],
        total_investment_transactions: 3,
      })
    }) as typeof fetch
    const plaid = new PlaidProvider(
      { clientId: 'c', secret: 's', env: 'sandbox', countryCodes: ['US'], redirectUri: null },
      fetchImpl,
    )
    const result = await plaid.getInvestments('access-1', '2026-10-01', TODAY)
    expect(offsets).toEqual([0, 2])
    expect(result.status === 'shared' && result.transactions.length).toBe(2)
  })
})

function plaidTrade(id: string) {
  return {
    investment_transaction_id: id,
    account_id: 'a1',
    security_id: null,
    date: '2026-11-01',
    name: 'Dividend',
    quantity: null,
    amount: -12.5,
    fees: null,
    type: 'cash',
    subtype: 'dividend',
  }
}

describe('adding them up', () => {
  it('works out a gain only from holdings with a known cost', () => {
    const gain = gainOf([
      { valueCents: 120_000, costBasisCents: 100_000 },
      { valueCents: 50_000, costBasisCents: null },
    ])
    expect(gain).toEqual({
      gainCents: 20_000,
      costBasisCents: 100_000,
      percent: 20,
      unknownCost: 1,
    })
    expect(gainOf([{ valueCents: 50_000, costBasisCents: null }])).toBeNull()
  })

  it('adds up the last year: income, money put in less taken out, and every fee', () => {
    const year = yearActivity(
      [
        activity({ kind: 'dividend', amountCents: -4_000 }),
        activity({ kind: 'interest', amountCents: -500 }),
        activity({ kind: 'contribution', amountCents: -50_000 }),
        activity({ kind: 'withdrawal', amountCents: 10_000 }),
        activity({ kind: 'fee', amountCents: 300 }),
        activity({ kind: 'buy', amountCents: 28_000, feesCents: 100 }),
        // Over a year ago: left out.
        activity({ kind: 'dividend', amountCents: -9_999, date: '2025-11-01' }),
      ],
      TODAY,
    )
    expect(year).toEqual({ incomeCents: 4_500, addedCents: 40_000, feesCents: 400 })
  })

  it('counts the same fund in two accounts once among the largest holdings', () => {
    const totals = investmentsTotals([
      {
        accountId: 'a',
        holdings: [{ ...holding(), gainCents: 50_000 }],
        valueCents: 300_000,
        gain: null,
        year: { incomeCents: 0, addedCents: 0, feesCents: 0 },
        recent: [],
      },
      {
        accountId: 'b',
        holdings: [
          { ...holding({ valueCents: 100_000, costBasisCents: null }), gainCents: null },
          {
            ...holding({
              securityId: 'sec-bond',
              name: 'Bond Fund',
              ticker: 'BND',
              valueCents: 100_000,
            }),
            gainCents: -150_000,
          },
        ],
        valueCents: 200_000,
        gain: null,
        year: { incomeCents: 0, addedCents: 0, feesCents: 0 },
        recent: [],
      },
    ])
    expect(totals?.largest).toEqual([
      { name: 'Total Market Index', ticker: 'VTI', percent: 80 },
      { name: 'Bond Fund', ticker: 'BND', percent: 20 },
    ])
    expect(investmentsTotals([])).toBeNull()
  })

  it('gives Ask Leeway one line, saying trades are not spending or income', () => {
    const digest = profileDigest(
      emptyProfile({
        investments: {
          accounts: 1,
          valueCents: 300_000,
          gain: { gainCents: 50_000, costBasisCents: 250_000, percent: 20, unknownCost: 0 },
          year: { incomeCents: 4_500, addedCents: 40_000, feesCents: 400 },
          largest: [{ name: 'Total Market Index', ticker: 'VTI', percent: 100 }],
        },
      }),
      dollars,
    )
    expect(digest).toContain(
      'Investments (1 account with holdings): $3,000 held, up $500 (20%) on what was paid. Largest: VTI 100%. Last 12 months: $45 dividends and interest, $400 put in, $4 fees. Trades and dividends are not spending or income.',
    )
  })
})

describe('saving them on each sync', () => {
  beforeEach(() => {
    bank.accounts.push(account('acc-brokerage', 'Brokerage', 'investment', 300_000))
  })

  const read = () => loadInvestments(ctx.db, TODAY)
  const status = async () => (await listConnections(ctx.db))[0]!.investments

  it('keeps holdings and trades, and never counts a trade as spending', async () => {
    bank.investments = { status: 'shared', holdings: [holding()], transactions: [trade()] }
    await linkBank(ctx, newLink('public-1'))
    const [brokerage] = await read()
    expect(brokerage).toMatchObject({
      valueCents: 300_000,
      gain: { gainCents: 50_000, percent: 20 },
      holdings: [{ name: 'Total Market Index', quantity: 10.5, gainCents: 50_000 }],
      recent: [{ kind: 'buy', amountCents: 28_000 }],
    })
    expect(await status()).toBe('shared')
    const { rows } = await ctx.db.query('SELECT 1 FROM transactions')
    expect(rows).toHaveLength(0)
  })

  it('reads two years of trades the first time, then the last month, dropping cancelled ones', async () => {
    const cancelled = trade({ date: '2026-11-10' })
    bank.investments = {
      status: 'shared',
      holdings: [holding()],
      transactions: [trade(), cancelled],
    }
    const { connectionId } = await linkBank(ctx, newLink('public-1'))
    expect(bank.investmentReads[0]).toEqual(tradeWindow(TODAY, false))
    expect(bank.investmentReads[0]![0]).toBe('2024-11-17')

    bank.investments = {
      status: 'shared',
      holdings: [holding({ valueCents: 310_000 })],
      transactions: [],
    }
    await syncConnection(ctx, connectionId)
    expect(bank.investmentReads[1]).toEqual(['2026-10-18', TODAY])
    const [brokerage] = await read()
    expect(brokerage!.valueCents).toBe(310_000)
    expect(brokerage!.recent).toEqual([])
  })

  it('asks an older login to reconnect once, and never again if the bank still says no', async () => {
    bank.investments = { status: 'needs_consent' }
    const { connectionId } = await linkBank(ctx, newLink('public-1'))
    expect(await status()).toBe('needs_consent')
    await reconnected(ctx, connectionId)
    expect(await status()).toBe('unavailable')
    const reads = bank.investmentReads.length
    await syncConnection(ctx, connectionId)
    expect(bank.investmentReads).toHaveLength(reads)
  })

  it('forgets what it kept once the bank stops sharing it', async () => {
    bank.investments = { status: 'shared', holdings: [holding()], transactions: [trade()] }
    const { connectionId } = await linkBank(ctx, newLink('public-1'))
    bank.investments = { status: 'none' }
    await syncConnection(ctx, connectionId)
    expect(await read()).toEqual([])
    expect(await status()).toBe('none')
  })

  it('leaves out a hidden account, as every other total does', async () => {
    bank.investments = { status: 'shared', holdings: [holding()], transactions: [] }
    await linkBank(ctx, newLink('public-1'))
    const brokerage = (await listAccounts(ctx.db)).find((a) => a.type === 'investment')!
    await updateAccount(ctx.db, brokerage.id, { hidden: true })
    expect(await read()).toEqual([])
  })

  it('never fails a sync over them', async () => {
    vi.spyOn(bank, 'getInvestments').mockRejectedValueOnce(new BankError('Plaid is down', true))
    const result = await linkBank(ctx, newLink('public-1'))
    expect(result.error).toBeNull()
    expect(await status()).toBeNull()
  })

  it('does not ask a login that has no investment account', async () => {
    bank.accounts = bank.accounts.filter((a) => a.type !== 'investment')
    await linkBank(ctx, newLink('public-1'))
    expect(bank.investmentReads).toHaveLength(0)
  })
})
