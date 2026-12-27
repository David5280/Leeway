// What an investment or retirement account holds and what it has earned, in
// totals the owner and an assistant can read at a glance. Pure: saved
// holdings and trades come in (investments/read.ts), summaries come out.
//
// A gain is only ever worked out from what the bank says was paid. Holdings
// the bank gives no cost for are left out of the gain and counted in
// unknownCost, so a gain never reads bigger or smaller than it is.

import type { InvestmentKind } from '../../bank/provider.js'
import { addDays, type IsoDate } from '../../lib/dates.js'

export interface Holding {
  securityId: string
  name: string
  ticker: string | null
  securityType: string | null
  quantity: number
  valueCents: number
  /** What was paid for all of it, or null when the bank does not say. */
  costBasisCents: number | null
  /** Value less what was paid, or null without a cost. */
  gainCents: number | null
}

/** A buy, sale, dividend, contribution or fee, as saved. */
export interface InvestmentActivity {
  date: IsoDate
  kind: InvestmentKind
  name: string
  securityName: string | null
  ticker: string | null
  quantity: number | null
  /** Positive is cash leaving the account's cash (a buy, a fee); negative is cash coming in. */
  amountCents: number
  feesCents: number | null
}

/** The gain on the holdings with a known cost, and what share of that cost it is. */
export interface Gain {
  gainCents: number
  costBasisCents: number
  /** The gain as a share of what was paid, to one decimal place; null when nothing was paid. */
  percent: number | null
  /** Holdings left out because the bank gave no cost for them. */
  unknownCost: number
}

/** The last year of an account's activity, added up. */
export interface YearActivity {
  /** Dividends and interest paid in, a positive amount. */
  incomeCents: number
  /** Money put in (contributions and deposits), less money taken out. */
  addedCents: number
  /** Fees charged, including those a trade carried. */
  feesCents: number
}

export interface AccountInvestments {
  accountId: string
  /** Largest first. */
  holdings: Holding[]
  /** What the holdings add up to, at the prices the bank lists them at. */
  valueCents: number
  /** What the account itself holds, as every other screen counts it. */
  balanceCents: number
  /** Null when no holding has a known cost. */
  gain: Gain | null
  year: YearActivity
  /** The latest activity, newest first. */
  recent: InvestmentActivity[]
}

/** How many of an account's latest trades its summary keeps. */
export const RECENT_ACTIVITY = 8

/** Adds what holdings are worth and what was paid for them, where the bank says. */
export function gainOf(holdings: Pick<Holding, 'valueCents' | 'costBasisCents'>[]): Gain | null {
  const known = holdings.filter((h) => h.costBasisCents !== null)
  if (known.length === 0) return null
  const costBasisCents = known.reduce((sum, h) => sum + h.costBasisCents!, 0)
  const gainCents = known.reduce((sum, h) => sum + h.valueCents - h.costBasisCents!, 0)
  return {
    gainCents,
    costBasisCents,
    percent: costBasisCents > 0 ? Math.round((gainCents / costBasisCents) * 1000) / 10 : null,
    unknownCost: holdings.length - known.length,
  }
}

/** Less than this apart is rounding. */
const SAME_CENTS = 100

/**
 * How much more a balance is than its holdings add up to, below 0 when it is
 * less, and 0 when they agree. Banks list holdings at prices that can be days
 * older than the balance, so the balance is the one to go by.
 */
export function beyondHoldings({
  balanceCents,
  valueCents,
}: Pick<AccountInvestments, 'balanceCents' | 'valueCents'>): number {
  const more = balanceCents - valueCents
  return Math.abs(more) < SAME_CENTS ? 0 : more
}

/** Money crossing into an account or out of it, as nothing the market does is. */
export const PUT_IN_KINDS: readonly InvestmentKind[] = ['contribution', 'withdrawal']

/** Adds up the year to `today`. Amounts flip sign so money in reads as positive. */
export function yearActivity(activity: InvestmentActivity[], today: IsoDate): YearActivity {
  const from = addDays(today, -365)
  const year = activity.filter((a) => a.date > from && a.date <= today)
  const total = (kinds: readonly InvestmentKind[]) =>
    year.filter((a) => kinds.includes(a.kind)).reduce((sum, a) => sum - a.amountCents, 0)
  // A fee entry's amount is the fee already; only a trade's own fees add to it.
  const tradeFees = year
    .filter((a) => a.kind !== 'fee')
    .reduce((sum, a) => sum + (a.feesCents ?? 0), 0)
  return {
    incomeCents: total(['dividend', 'interest']),
    addedCents: total(PUT_IN_KINDS),
    // A fee entry is cash out (positive), so its flipped total is negative.
    feesCents: -total(['fee']) + tradeFees,
  }
}

/** One account's summary from its holdings and its activity, newest first. */
export function accountInvestments(
  { accountId, balanceCents }: { accountId: string; balanceCents: number | null },
  holdings: Omit<Holding, 'gainCents'>[],
  activity: InvestmentActivity[],
  today: IsoDate,
): AccountInvestments {
  const withGains = holdings
    .map((h) => ({
      ...h,
      gainCents: h.costBasisCents === null ? null : h.valueCents - h.costBasisCents,
    }))
    .sort((a, b) => b.valueCents - a.valueCents)
  const valueCents = withGains.reduce((sum, h) => sum + h.valueCents, 0)
  return {
    accountId,
    holdings: withGains,
    valueCents,
    balanceCents: balanceCents ?? valueCents,
    gain: gainOf(withGains),
    year: yearActivity(activity, today),
    recent: activity.slice(0, RECENT_ACTIVITY),
  }
}

/** A holding's share of everything invested, the same fund in two accounts counted once. */
export interface LargestHolding {
  name: string
  ticker: string | null
  /** Its share of the total value, in whole percent. */
  percent: number
}

/** Every account's investments added together, for the profile and Ask Leeway. */
export interface InvestmentsTotals {
  accounts: number
  /** What the holdings add up to, and the balances of the accounts they are in. */
  valueCents: number
  balanceCents: number
  gain: Gain | null
  year: YearActivity
  /** The biggest holdings, largest first, so too much in one place shows. */
  largest: LargestHolding[]
  /** What it is made of, by kind of asset, largest first. */
  mix: MixPart[]
}

/** How many of the biggest holdings the totals name. */
export const LARGEST_HOLDINGS = 3

export function investmentsTotals(accounts: AccountInvestments[]): InvestmentsTotals | null {
  if (accounts.length === 0) return null
  const sum = (pick: (a: AccountInvestments) => number) =>
    accounts.reduce((total, a) => total + pick(a), 0)
  const valueCents = sum((a) => a.valueCents)
  const holdings = accounts.flatMap((a) => a.holdings)
  return {
    accounts: accounts.length,
    valueCents,
    balanceCents: sum((a) => a.balanceCents),
    gain: gainOf(holdings),
    year: {
      incomeCents: sum((a) => a.year.incomeCents),
      addedCents: sum((a) => a.year.addedCents),
      feesCents: sum((a) => a.year.feesCents),
    },
    largest: largestHoldings(holdings, valueCents),
    mix: investmentMix(holdings),
  }
}

/** The biggest holdings across accounts, each security added up once. */
function largestHoldings(holdings: Holding[], valueCents: number): LargestHolding[] {
  if (valueCents <= 0) return []
  const bySecurity = new Map<string, { name: string; ticker: string | null; cents: number }>()
  for (const h of holdings) {
    const seen = bySecurity.get(h.securityId)
    if (seen) seen.cents += h.valueCents
    else bySecurity.set(h.securityId, { name: h.name, ticker: h.ticker, cents: h.valueCents })
  }
  return [...bySecurity.values()]
    .sort((a, b) => b.cents - a.cents)
    .slice(0, LARGEST_HOLDINGS)
    .map(({ name, ticker, cents }) => ({
      name,
      ticker,
      percent: Math.round((cents / valueCents) * 100),
    }))
}

// What investments are made of: each holding sorted into one kind of asset
// (US stocks, international stocks, bonds and so on), then added up across
// every account. Banks say only a security's type ("mutual fund", "etf"),
// not what a fund holds, so a fund is sorted by what its name says it
// tracks. Wealth's mix card, get_investments and the profile digest all
// read this one sorting.

/** One kind of asset, broad enough to read at a glance. */
export type AssetClass =
  | 'us_stocks'
  | 'international_stocks'
  | 'single_stocks'
  | 'mixed'
  | 'bonds'
  | 'cash'
  | 'crypto'
  | 'other'

/** One kind of asset in the mix, with its share of everything invested. */
export interface MixPart {
  assetClass: AssetClass
  valueCents: number
  /** Its share of the total value, in whole percent. */
  percent: number
  /** How many holdings it adds up. */
  holdings: number
  /** The gain on its holdings with a known cost; null when none has one. */
  gain: Gain | null
}

// Words in a fund's name, checked in this order: a target-date fund holds
// stocks and bonds both, and an international bond fund is still bonds.
const MIXED =
  /\b(target|retirement 20\d\d|freedom|lifecycle|lifepath|lifestrategy|balanced|allocation|wellington|wellesley)\b/i
const BONDS =
  /\b(bonds?|treasury|treasuries|fixed income|municipal|tips|aggregate|inflation[- ]protected|gnma)\b/i
const CASH = /\b(money market|money fund|cash reserves)\b/i
const INTERNATIONAL =
  /\b(international|intl|ex[- ]u\.?s\b|developed|emerging|foreign|eafe|europe|pacific)/i

/** The kind of asset a holding is, from its bank's type and its name. */
export function assetClass({
  securityType,
  name,
}: Pick<Holding, 'securityType' | 'name'>): AssetClass {
  const type = securityType?.toLowerCase() ?? ''
  if (type === 'cash' || CASH.test(name)) return 'cash'
  if (type === 'cryptocurrency') return 'crypto'
  if (type === 'fixed income') return 'bonds'
  // A company's own shares, not a fund.
  if (type === 'equity') return 'single_stocks'
  if (type !== 'mutual fund' && type !== 'etf') return 'other'
  if (MIXED.test(name)) return 'mixed'
  if (BONDS.test(name)) return 'bonds'
  return INTERNATIONAL.test(name) ? 'international_stocks' : 'us_stocks'
}

/**
 * Every holding's kind added up, largest first. Kinds worth nothing or less
 * (a margin balance) are left out, and shares are of what is left, so they
 * never pass 100%.
 */
export function investmentMix(holdings: Holding[]): MixPart[] {
  const byClass = new Map<AssetClass, Holding[]>()
  for (const holding of holdings) {
    const kind = assetClass(holding)
    byClass.set(kind, [...(byClass.get(kind) ?? []), holding])
  }
  const kinds = [...byClass]
    .map(([kind, held]) => ({ kind, held, cents: held.reduce((sum, h) => sum + h.valueCents, 0) }))
    .filter(({ cents }) => cents > 0)
  const totalCents = kinds.reduce((sum, { cents }) => sum + cents, 0)
  return kinds
    .map(({ kind, held, cents }) => ({
      assetClass: kind,
      valueCents: cents,
      percent: Math.round((cents / totalCents) * 100),
      holdings: held.length,
      gain: gainOf(held),
    }))
    .sort((a, b) => b.valueCents - a.valueCents)
}
