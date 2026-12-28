// What an account has grown by since money first went in: what it holds now,
// less what the owner put in. Banks say what each holding cost, but some count
// a reinvested dividend as money paid and some don't, and few say what was put
// in, above all for one rolled over from an old job. The trades settle it:
// money that bought something and came from neither a sale nor a dividend came
// from outside. So a deposit never reads as growth, and a dividend always does.
//
// It holds only while the trades reach back to the start, which the shares
// check: those bought and sold have to come to those held. Otherwise there is
// no growth to give, and the gain on what was paid (summary.ts) stands in. Pure.

import { maxDate, minDate, type IsoDate } from '../../lib/dates.js'
import { sum } from '../../lib/money.js'
import { assetClass, type Holding, type InvestmentActivity } from './summary.js'

export interface Deposit {
  date: IsoDate
  cents: number
}

export interface Growth {
  /** The day of the first trade, when the money went in. */
  since: IsoDate
  /** What was put in that day and after, less what was taken out. */
  putInCents: number
  /** What it holds now, less that. */
  growthCents: number
  /** Growth as a share of what was put in, to one decimal place; null when no more went in than came out. */
  percent: number | null
  /** The part of growth paid as dividends and interest. */
  incomeCents: number
  /** Money put in after the first day, or taken out (below 0), oldest first. */
  deposits: Deposit[]
  /** The day from which each day's growth can be told: later than since while the bank leaves a deposit out. */
  knownFrom: IsoDate
  /** What each holding has done, its own dividends counted, by securityId; what cash earned is in income only. */
  byHolding: Record<string, number>
}

/** Money coming into a holding, or out of it, by what kind of trade it was. */
const SIGNS: Partial<Record<InvestmentActivity['kind'], 1 | -1>> = {
  buy: 1,
  sell: 1,
  dividend: 1,
  interest: 1,
  fee: 1,
  // Pay put straight into a fund, and shares sold to be taken out: cash in and out of the account.
  contribution: -1,
  withdrawal: -1,
}
const INCOME: readonly InvestmentActivity['kind'][] = ['dividend', 'interest']
/** How banks list cash crossing into an account or out of it; a rollover can come as any of them. */
const CROSSING: readonly InvestmentActivity['kind'][] = [
  'contribution',
  'withdrawal',
  'transfer',
  'other',
]

/** Shares are kept to eight places, and banks round them to three. */
const SAME_SHARES = 0.01

/** One name for a security in the holdings and in the trades, which share no id. */
const keyOf = (ticker: string | null, name: string | null): string => ticker ?? name ?? ''

/** A money fund is cash waiting: buying one moves nothing in or out. A trade gives no type, so its name says. */
const isCash = (name: string | null, securityType: string | null = null): boolean =>
  name === null || assetClass({ name, securityType }) === 'cash'

/** What the owner's own money put into these trades' holding comes to. */
const ownMoney = (trades: InvestmentActivity[]): number =>
  sum(trades.map((trade) => trade.amountCents * (SIGNS[trade.kind] ?? 0)))

const incomeOf = (trades: InvestmentActivity[]): number =>
  0 - sum(trades.filter((one) => INCOME.includes(one.kind)).map((one) => one.amountCents))

/** Whether these trades explain all of the shares held; ones moved in from elsewhere arrive with no price. */
const explains = (trades: InvestmentActivity[], held: number): boolean =>
  trades.every((trade) => trade.kind !== 'transfer') &&
  Math.abs(sum(trades.map((trade) => trade.quantity ?? 0)) - held) <= SAME_SHARES

/** Less than this apart is rounding. */
const SAME_CENTS = 100

/** Every deposit the bank lists, and the day from which they are sure to be all of them. */
function depositsIn(trades: InvestmentActivity[], since: IsoDate, putInCents: number) {
  const listed = trades
    .filter((trade) => CROSSING.includes(trade.kind) && trade.amountCents !== 0)
    .map(({ date, amountCents }): Deposit => ({ date, cents: 0 - amountCents }))
    .sort((a, b) => a.date.localeCompare(b.date))
  const allListed = Math.abs(sum(listed.map((one) => one.cents)) - putInCents) < SAME_CENTS
  return {
    deposits: listed.filter((one) => one.date > since),
    knownFrom: allListed ? since : lastBought(trades, since),
  }
}

/** The last day more was bought than sales and dividends paid for, so nothing unseen came after it. */
const lastBought = (trades: InvestmentActivity[], since: IsoDate): IsoDate =>
  trades
    .map(({ date }) => date)
    .filter((day) => ownMoney(trades.filter(({ date }) => date === day)) >= SAME_CENTS)
    .reduce(maxDate, since)

/** Null with no trades, or while they don't reach back to the start. */
export function growthOf(
  balanceCents: number,
  holdings: Holding[],
  trades: InvestmentActivity[],
): Growth | null {
  if (trades.length === 0) return null
  const inCash = holdings.filter((one) => isCash(one.name, one.securityType))
  const invested = new Map(
    holdings
      .filter((one) => !inCash.includes(one))
      .map((one) => [keyOf(one.ticker, one.name), one]),
  )
  const cashKeys = new Set(inCash.map((one) => keyOf(one.ticker, one.name)))
  const onCash = (trade: InvestmentActivity) =>
    isCash(trade.securityName) || cashKeys.has(keyOf(trade.ticker, trade.securityName))

  const keyed = trades
    .filter((trade) => !onCash(trade))
    .map((trade) => ({ key: keyOf(trade.ticker, trade.securityName), trade }))
  const tradesOf = (key: string) => keyed.filter((one) => one.key === key).map(({ trade }) => trade)
  const keys = [...new Set([...invested.keys(), ...keyed.map(({ key }) => key)])]
  if (!keys.every((key) => explains(tradesOf(key), invested.get(key)?.quantity ?? 0))) return null

  // What cash earned or was charged came from no holding, and is cash still, or has bought one.
  const cashEarned = trades
    .filter(onCash)
    .filter((trade) => INCOME.includes(trade.kind) || trade.kind === 'fee')
  const cashCents = sum(inCash.map((one) => one.valueCents))
  const putInCents =
    sum(keys.map((key) => ownMoney(tradesOf(key)))) + ownMoney(cashEarned) + cashCents
  const growthCents = balanceCents - putInCents
  const since = trades.map((trade) => trade.date).reduce(minDate)
  return {
    since,
    ...depositsIn(trades, since, putInCents),
    putInCents,
    growthCents,
    percent: putInCents > 0 ? Math.round((growthCents / putInCents) * 1000) / 10 : null,
    incomeCents: incomeOf(trades),
    byHolding: Object.fromEntries(
      [...invested].map(([key, one]) => [one.securityId, one.valueCents - ownMoney(tradesOf(key))]),
    ),
  }
}
