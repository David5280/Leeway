// Plaid Investments in Leeway's terms: holdings named from their securities,
// each trade's kind and sign, which failures are answers, and paging.

import { describe, expect, it } from 'vitest'
import { PlaidProvider } from '../src/bank/plaid.js'
import {
  investmentKind,
  investmentsFailure,
  toBankHoldings,
  toBankInvestmentTransactions,
} from '../src/bank/plaidInvestments.js'

const TODAY = '2026-11-17'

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
    // Plaid files income under "fee" too; only a real fee is one.
    expect(investmentKind('fee', 'qualified dividend')).toBe('dividend')
    expect(investmentKind('fee', 'interest')).toBe('interest')
    expect(investmentKind('fee', 'unqualified gain')).toBe('dividend')
    expect(investmentKind('fee', 'return of principal')).toBe('other')
    expect(investmentKind('fee', 'account fee')).toBe('fee')
    expect(investmentKind('fee', null)).toBe('fee')
    expect(investmentKind('cash', 'stock distribution')).toBe('other')
  })

  it('reads a 401(k) deferral filed as a buy as money put in, and a distribution sale as taken out', () => {
    const [deferral, distribution, buy] = toBankInvestmentTransactions({
      investment_transactions: [
        { ...plaidTrade('t1'), type: 'buy', subtype: 'contribution', amount: 500 },
        { ...plaidTrade('t2'), type: 'sell', subtype: 'distribution', amount: -200 },
        { ...plaidTrade('t3'), type: 'buy', subtype: 'buy', amount: 280 },
      ],
      securities: [],
    })
    expect(deferral).toMatchObject({ kind: 'contribution', amountCents: -50_000 })
    expect(distribution).toMatchObject({ kind: 'withdrawal', amountCents: 20_000 })
    expect(buy).toMatchObject({ kind: 'buy', amountCents: 28_000 })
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
      {
        clientId: 'c',
        secret: 's',
        env: 'sandbox' as const,
        countryCodes: ['US'],
        redirectUri: null,
      },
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
