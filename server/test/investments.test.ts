// What investment and retirement accounts hold (Plaid Investments): reading
// Plaid's answer, saving it on each sync, asking an older login to reconnect
// once, and adding it up for the owner and Ask Leeway.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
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
  beyondHoldings,
  assetClass,
  gainOf,
  investmentMix,
  investmentsTotals,
  yearActivity,
  type Holding,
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

  it('counts a fee once when its entry also lists it as its fees', () => {
    const year = yearActivity([activity({ kind: 'fee', amountCents: 300, feesCents: 300 })], TODAY)
    expect(year.feesCents).toBe(300)
  })

  it('counts the same fund in two accounts once among the largest holdings', () => {
    const totals = investmentsTotals([
      {
        accountId: 'a',
        holdings: [{ ...holding(), gainCents: 50_000 }],
        ...{ valueCents: 300_000, balanceCents: 310_000 },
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
        ...{ valueCents: 200_000, balanceCents: 200_000 },
        gain: null,
        year: { incomeCents: 0, addedCents: 0, feesCents: 0 },
        recent: [],
      },
    ])
    expect(totals).toMatchObject({ valueCents: 500_000, balanceCents: 510_000 })
    expect(totals?.largest).toEqual([
      { name: 'Total Market Index', ticker: 'VTI', percent: 80 },
      { name: 'Bond Fund', ticker: 'BND', percent: 20 },
    ])
    expect(
      totals?.mix.map(({ assetClass, percent, holdings }) => [assetClass, percent, holdings]),
    ).toEqual([
      ['us_stocks', 80, 2],
      ['bonds', 20, 1],
    ])
    expect(investmentsTotals([])).toBeNull()
  })

  it('sorts each holding into a kind of asset by its type and what its name says it tracks', () => {
    const kind = (securityType: string | null, name = 'Fund') => assetClass({ securityType, name })
    expect([
      kind('mutual fund', 'Fidelity Total Market Index Fund'),
      kind('etf', 'Vanguard Total International Stock ETF'),
      kind('mutual fund', 'Fidelity Freedom 2050 Fund'),
      kind('mutual fund', 'BlackRock LifePath Index 2050 Fund'),
      kind('etf', 'iShares Core MSCI EAFE ETF'),
      kind('mutual fund', 'Fidelity Total International Index ex-U.S. Fund'),
      kind('mutual fund', 'Vanguard Short-Term Inflation-Protected Securities'),
      kind('mutual fund', 'Schwab Value Advantage Money Fund'),
      kind('etf', 'iShares Core US Aggregate Bond ETF'),
      kind('mutual fund', 'Fidelity Government Money Market Fund'),
      kind('cash'),
      kind('equity', 'Apple Inc'),
      kind('fixed income', 'US Treasury Note'),
      kind('cryptocurrency', 'Bitcoin'),
      kind('derivative', 'Call option'),
      kind(null),
    ]).toEqual([
      'us_stocks',
      'international_stocks',
      'mixed',
      'mixed',
      'international_stocks',
      'international_stocks',
      'bonds',
      'cash',
      'bonds',
      'cash',
      'cash',
      'single_stocks',
      'bonds',
      'crypto',
      'other',
      'other',
    ])
  })

  it('adds the mix up largest first, with the gain on each kind, and leaves out kinds worth nothing', () => {
    const held = (fields: Partial<Holding>): Holding => ({
      securityId: fields.name ?? 'x',
      name: 'Fund',
      ticker: null,
      securityType: 'mutual fund',
      quantity: 1,
      valueCents: 0,
      costBasisCents: null,
      gainCents: null,
      ...fields,
    })
    const mix = investmentMix([
      held({ name: 'Total Market Index', valueCents: 69_000 }),
      held({ name: 'Total International Index', valueCents: 29_000 }),
      held({ name: 'Nokia', securityType: 'equity', valueCents: 1_000, costBasisCents: 500 }),
      held({ name: 'Apple', securityType: 'equity', valueCents: 1_000, costBasisCents: 3_500 }),
      held({ name: 'Money Market', valueCents: 0 }),
    ])
    expect(mix).toEqual([
      { assetClass: 'us_stocks', valueCents: 69_000, percent: 69, holdings: 1, gain: null },
      {
        assetClass: 'international_stocks',
        valueCents: 29_000,
        percent: 29,
        holdings: 1,
        gain: null,
      },
      {
        assetClass: 'single_stocks',
        valueCents: 2_000,
        percent: 2,
        holdings: 2,
        gain: { gainCents: -2_000, costBasisCents: 4_000, percent: -50, unknownCost: 0 },
      },
    ])
    expect(investmentMix([held({ valueCents: 0 })])).toEqual([])
    // A margin balance owed is left out, so shares never pass 100%.
    const margin = investmentMix([
      held({ name: 'S&P 500 Index', valueCents: 10_000 }),
      held({ name: 'Cash', securityType: 'cash', valueCents: -2_000 }),
    ])
    expect(margin.map((part) => [part.assetClass, part.percent])).toEqual([['us_stocks', 100]])
  })

  it('takes a balance and holdings within a dollar for the same', () => {
    expect(beyondHoldings({ balanceCents: 300_099, valueCents: 300_000 })).toBe(0)
    expect(beyondHoldings({ balanceCents: 304_000, valueCents: 300_000 })).toBe(4_000)
    expect(beyondHoldings({ balanceCents: 296_000, valueCents: 300_000 })).toBe(-4_000)
  })

  it('gives Ask Leeway one line, saying trades are not spending or income', () => {
    const digestAt = (balanceCents: number) =>
      profileDigest(
        emptyProfile({
          investments: {
            accounts: 1,
            ...{ valueCents: 300_000, balanceCents },
            gain: { gainCents: 50_000, costBasisCents: 250_000, percent: 20, unknownCost: 0 },
            year: { incomeCents: 4_500, addedCents: 40_000, feesCents: 400 },
            largest: [{ name: 'Total Market Index', ticker: 'VTI', percent: 100 }],
            mix: [
              {
                assetClass: 'us_stocks',
                valueCents: 290_000,
                percent: 97,
                holdings: 1,
                gain: null,
              },
              {
                assetClass: 'single_stocks',
                valueCents: 10_000,
                percent: 3,
                holdings: 1,
                gain: { gainCents: -3_000, costBasisCents: 13_000, percent: -23.1, unknownCost: 0 },
              },
              { assetClass: 'cash', valueCents: 100, percent: 0, holdings: 1, gain: null },
            ],
          },
        }),
        dollars,
      )
    expect(digestAt(300_000)).toContain(
      'Investments (1 account with holdings): $3,000 held, up $500 (20%) on what was paid. Largest: VTI 100%. Mix: US stock funds 97%, single stocks 3% (down 23.1% on what was paid), cash under 1% (funds sorted by what their names say they track). Last 12 months: $45 dividends and interest, $400 put in, $4 fees. Trades and dividends are not spending or income.',
    )
    expect(digestAt(304_000)).toContain(
      "on what was paid. The accounts' balances come to $3,040: go by those, since a bank's prices for holdings can be days older. Largest",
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

  it('says what it has grown by, from every trade kept and not only the last year’s', async () => {
    const bought = trade({ date: '2025-01-15', quantity: 10.5, amountCents: 250_000 })
    bank.investments = { status: 'shared', holdings: [holding()], transactions: [bought] }
    await linkBank(ctx, newLink('public-1'))
    const [brokerage] = await read()
    expect(brokerage!.growth).toEqual({
      ...{ since: '2025-01-15', deposits: [], knownFrom: '2025-01-15' },
      ...{ putInCents: 250_000, growthCents: 50_000, percent: 20 },
      ...{ incomeCents: 0, byHolding: { 'sec-index': 50_000 } },
    })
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
    // The bank still says the account holds what it did.
    expect(brokerage).toMatchObject({ valueCents: 310_000, balanceCents: 300_000 })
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
    // Its own page still shows what it holds.
    expect(await loadInvestments(ctx.db, TODAY, brokerage.id)).toHaveLength(1)
  })

  it('saves a trade listed twice once, rather than failing the sync', async () => {
    const twice = trade()
    bank.investments = { status: 'shared', holdings: [holding()], transactions: [twice, twice] }
    const result = await linkBank(ctx, newLink('public-1'))
    expect(result.error).toBeNull()
    expect((await read())[0]!.recent).toHaveLength(1)
  })

  it('reads two years again for an investment account new to a login', async () => {
    bank.investments = { status: 'shared', holdings: [holding()], transactions: [trade()] }
    const { connectionId } = await linkBank(ctx, newLink('public-1'))
    bank.accounts.push(account('acc-401k', '401(k)', 'investment', 900_000))
    await syncConnection(ctx, connectionId)
    expect(bank.investmentReads[1]![0]).toBe('2024-11-17')
  })

  it('takes account numbers out of names before they reach Ask Leeway', async () => {
    const deposit = trade({ kind: 'contribution', name: 'Contribution from checking xxxx0000' })
    bank.investments = { status: 'shared', holdings: [holding()], transactions: [deposit] }
    await linkBank(ctx, newLink('public-1'))
    const [activity] = (await read())[0]!.recent
    expect(activity!.name).not.toContain('0000')
  })

  it("keeps the numbers that are part of a fund's name", async () => {
    const fund = holding({ name: 'Target Retirement 2050 Fund', ticker: null })
    bank.investments = { status: 'shared', holdings: [fund], transactions: [] }
    await linkBank(ctx, newLink('public-1'))
    expect((await read())[0]!.holdings[0]!.name).toBe('Target Retirement 2050 Fund')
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
