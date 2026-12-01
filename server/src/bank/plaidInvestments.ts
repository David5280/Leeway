// Plaid's Investments product in Leeway's terms: what each account holds, and
// its buys, sales, dividends, contributions and fees. readInvestments asks
// Plaid; the rest is pure, turning /investments/holdings/get and
// /investments/transactions/get responses into Leeway's rows.

import type { IsoDate } from '../lib/dates.js'
import { toCents, toCentsOrNull } from '../lib/money.js'
import {
  BankError,
  type BankHolding,
  type BankInvestmentTransaction,
  type InvestmentKind,
  type InvestmentsResult,
} from './provider.js'

/** A POST to Plaid, as PlaidProvider makes it. */
export type PlaidCall = <T>(endpoint: string, body: Record<string, unknown>) => Promise<T>

/** How many investment trades Plaid sends per page, its most. */
const INVESTMENT_PAGE = 500

export interface PlaidSecurity {
  security_id: string
  name: string | null
  ticker_symbol: string | null
  type: string | null
}

interface PlaidHolding {
  account_id: string
  security_id: string
  institution_value: number
  cost_basis: number | null
  quantity: number
}

export interface PlaidHoldings {
  holdings: PlaidHolding[]
  securities: PlaidSecurity[]
}

interface PlaidInvestmentTransaction {
  investment_transaction_id: string
  account_id: string
  security_id: string | null
  date: IsoDate
  name: string
  quantity: number | null
  amount: number
  fees: number | null
  type: string
  subtype: string | null
}

export interface PlaidInvestmentTransactions {
  investment_transactions: PlaidInvestmentTransaction[]
  securities: PlaidSecurity[]
  total_investment_transactions: number
}

/**
 * Plaid's failures that mean there is nothing to read: no investment account
 * on this login, or a Plaid account not enabled for Investments.
 */
const NONE_CODES = new Set(['NO_INVESTMENT_ACCOUNTS', 'PRODUCTS_NOT_SUPPORTED', 'INVALID_PRODUCT'])

/** Plaid's failures that mean the owner has not yet agreed to share investments. */
const CONSENT_CODES = new Set(['ADDITIONAL_CONSENT_REQUIRED', 'ACCESS_NOT_GRANTED'])

/**
 * What a failed investments call means, or null for a failure worth throwing:
 * the bank being down, data not ready yet, or a login that needs signing in.
 */
export function investmentsFailure(code: string | null): InvestmentsResult | null {
  if (code && NONE_CODES.has(code)) return { status: 'none' }
  if (code && CONSENT_CODES.has(code)) return { status: 'needs_consent' }
  return null
}

/** Each security by its id, for naming holdings and trades. */
function securitiesById(securities: PlaidSecurity[]): Map<string, PlaidSecurity> {
  return new Map(securities.map((security) => [security.security_id, security]))
}

/** Every holding in a /investments/holdings/get response, in Leeway's terms. */
export function toBankHoldings({ holdings, securities }: PlaidHoldings): BankHolding[] {
  const byId = securitiesById(securities)
  return holdings.map((holding) => {
    const security = byId.get(holding.security_id)
    return {
      providerAccountId: holding.account_id,
      securityId: holding.security_id,
      name: security?.name ?? security?.ticker_symbol ?? 'Unnamed holding',
      ticker: security?.ticker_symbol ?? null,
      securityType: security?.type ?? null,
      quantity: holding.quantity,
      valueCents: toCents(holding.institution_value),
      costBasisCents: toCentsOrNull(holding.cost_basis),
    }
  })
}

/**
 * Words in a cash or fee subtype that say what it was, checked in this order.
 * Plaid files dividends and interest under "fee" as well as "cash", and a
 * return of principal or a stock distribution is neither income nor money out.
 */
const CASH_KINDS: [RegExp, InvestmentKind][] = [
  [/return of principal|stock distribution/, 'other'],
  [/dividend|capital gain|unqualified gain/, 'dividend'],
  [/interest/, 'interest'],
  [/contribution|deposit/, 'contribution'],
  [/withdrawal|distribution/, 'withdrawal'],
  [/fee/, 'fee'],
]

/**
 * Plaid's type and subtype as one plain kind. A reinvested dividend is its
 * buy; the dividend itself arrives as a cash entry of its own. A 401(k)
 * payroll deferral often comes as a buy of subtype "contribution", and a
 * withdrawal as a sale of subtype "distribution": those are money put in and
 * taken out.
 */
export function investmentKind(type: string, subtype: string | null): InvestmentKind {
  const words = (subtype ?? '').toLowerCase()
  if (type === 'buy') return words.includes('contribution') ? 'contribution' : 'buy'
  if (type === 'sell') return words === 'distribution' ? 'withdrawal' : 'sell'
  if (type === 'transfer') return 'transfer'
  if (type !== 'cash' && type !== 'fee') return 'other'
  const kind = CASH_KINDS.find(([pattern]) => pattern.test(words))?.[1]
  return kind ?? (type === 'fee' ? 'fee' : 'other')
}

/**
 * The amount in Leeway's sign: positive is cash leaving the account's cash.
 * Plaid's sign already matches, except where a buy or a sale stands for money
 * put in or taken out: the buy's cash came in from outside, so it counts as
 * money in, and the sale's cash left.
 */
function amountOf(type: string, kind: InvestmentKind, amount: number): number {
  const cents = toCents(amount)
  if (type === 'buy' && kind === 'contribution') return -Math.abs(cents)
  if (type === 'sell' && kind === 'withdrawal') return Math.abs(cents)
  return cents
}

/** Every trade and cash entry in a /investments/transactions/get page, in Leeway's terms. */
export function toBankInvestmentTransactions({
  investment_transactions: rows,
  securities,
}: Pick<
  PlaidInvestmentTransactions,
  'investment_transactions' | 'securities'
>): BankInvestmentTransaction[] {
  const byId = securitiesById(securities)
  return rows.map((row) => {
    const security = row.security_id ? byId.get(row.security_id) : undefined
    const kind = investmentKind(row.type, row.subtype)
    return {
      providerTransactionId: row.investment_transaction_id,
      providerAccountId: row.account_id,
      date: row.date,
      name: row.name,
      kind,
      securityName: security?.name ?? null,
      ticker: security?.ticker_symbol ?? null,
      quantity: row.quantity,
      amountCents: amountOf(row.type, kind, row.amount),
      feesCents: toCentsOrNull(row.fees),
    }
  })
}

/**
 * What a login's investment accounts hold, and their trades from `since` to
 * `until`, every page of them. A login with none, or one that never agreed
 * to share them, is an answer, not a failure.
 */
export async function readInvestments(
  call: PlaidCall,
  accessToken: string,
  since: IsoDate,
  until: IsoDate,
): Promise<InvestmentsResult> {
  try {
    const holdings = await call<PlaidHoldings>('/investments/holdings/get', {
      access_token: accessToken,
    })
    const transactions: BankInvestmentTransaction[] = []
    let total = Infinity
    while (transactions.length < total) {
      const page = await call<PlaidInvestmentTransactions>('/investments/transactions/get', {
        access_token: accessToken,
        start_date: since,
        end_date: until,
        options: { count: INVESTMENT_PAGE, offset: transactions.length },
      })
      total = page.total_investment_transactions
      // An empty page ends it, so a total that shrank mid-read cannot loop forever.
      if (page.investment_transactions.length === 0) break
      transactions.push(...toBankInvestmentTransactions(page))
    }
    return { status: 'shared', holdings: toBankHoldings(holdings), transactions }
  } catch (error) {
    const known = error instanceof BankError ? investmentsFailure(error.code) : null
    if (known) return known
    throw error
  }
}
