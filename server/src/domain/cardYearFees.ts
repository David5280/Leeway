// Whether a card is worth its yearly fee: the last one, less the credits the
// card has given back since (a travel credit, a dining credit), told while
// there is still time to change cards before the next. What a bank never
// sends, like points and lounge visits, is the owner's to weigh.

import type { Db } from '../db/pool.js'
import { addDays, addMonths, maxDate, type IsoDate } from '../lib/dates.js'
import { sum } from '../lib/money.js'
import { accountMasks, accountNames } from './accounts.js'
import { saysCardPayment } from './cardPaymentWords.js'
import { rangeParams, WHOLE_IN_RANGES_SQL } from './categoryTotals.js'
import { merchantDisplayName } from './transactionName.js'

/** The price of holding a card, in the words banks use: "ANNUAL MEMBERSHIP FEE". */
const YEARLY_FEE = /\b(?:annual|yearly)\b.*\bfee\b|\bmembership\s+fee\b/i

export const isYearlyFee = (bankText: string): boolean => YEARLY_FEE.test(bankText)

/** Money a card gives back as a perk: "TRAVEL CREDIT $300/YEAR". */
const CREDIT = /\bcredits?\b/i
/** Credits that are no perk: money moved, or lent while a dispute is looked into. */
const NO_PERK = /\b(?:balance|transfer|dispute|provisional|temporary)\b/i

/** Far enough back for the last fee, a few weeks late, and the one before it. */
const LOOKBACK_MONTHS = 26
/** A fee longer ago than this has not come back, so the card has none now. */
const FEE_MONTHS = 13

/** A line on a credit card, as read to find its fees and credits. */
export interface CardLine {
  accountId: string
  date: IsoDate
  /** The bank's own text. */
  name: string
  /** What the app calls it. */
  shown: string
  /** Below 0 for money back. */
  amountCents: number
}

/** A kind of credit, and what it came to since the last fee. */
export interface CardCredit {
  name: string
  totalCents: number
  count: number
  lastOn: IsoDate
}

export interface CardYearFee {
  accountId: string
  accountName: string
  feeCents: number
  paidOn: IsoDate
  /** The fee a year earlier; null when none was seen. */
  beforeCents: number | null
  /** About when the next one comes. */
  nextOn: IsoDate
  /** The credits since, the most money first. */
  credits: CardCredit[]
  creditsCents: number
  /** The fee less the credits; below 0 when they came to more. */
  costCents: number
}

/** The credits among a card's lines, by name. */
function creditsOf(lines: CardLine[]): CardCredit[] {
  const byName = new Map<string, CardLine[]>()
  for (const line of lines) byName.set(line.shown, [...(byName.get(line.shown) ?? []), line])
  return [...byName]
    .map(([name, group]) => ({
      name,
      totalCents: -sum(group.map((line) => line.amountCents)),
      count: group.length,
      lastOn: group.map((line) => line.date).reduce(maxDate),
    }))
    .sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name))
}

const isPerk = ({ name, amountCents }: CardLine): boolean =>
  amountCents < 0 && CREDIT.test(name) && !NO_PERK.test(name) && !saysCardPayment(name, null)

/** One card's fee and credits; null without a fee in about the past year, or once it was given back. */
function feeOf(lines: CardLine[], accountName: string, today: IsoDate): CardYearFee | null {
  const fees = lines
    .filter((line) => isYearlyFee(line.name))
    .sort((a, b) => b.date.localeCompare(a.date))
  const [last, before] = fees.filter((line) => line.amountCents > 0)
  if (!last || last.date < addMonths(today, -FEE_MONTHS)) return null
  const since = lines.filter((line) => line.date >= last.date)
  if (since.some((line) => fees.includes(line) && line.amountCents < 0)) return null
  const credits = creditsOf(since.filter(isPerk))
  const creditsCents = sum(credits.map((credit) => credit.totalCents))
  return {
    ...{ accountId: last.accountId, accountName, feeCents: last.amountCents, paidOn: last.date },
    beforeCents: before?.amountCents ?? null,
    nextOn: addMonths(last.date, 12),
    ...{ credits, creditsCents, costCents: last.amountCents - creditsCents },
  }
}

/** Every card with a yearly fee, the one that costs the most after its credits first. Pure. */
export function cardYearFeesOf(
  lines: CardLine[],
  names: ReadonlyMap<string, string>,
  today: IsoDate,
): CardYearFee[] {
  const cards = [...new Set(lines.map((line) => line.accountId))]
  return cards
    .flatMap((id) => {
      const own = lines.filter((line) => line.accountId === id)
      return feeOf(own, names.get(id)!, today) ?? []
    })
    .sort((a, b) => b.costCents - a.costCents)
}

/** The yearly fees of the credit cards the owner counts. */
export async function readCardYearFees(db: Db, today: IsoDate): Promise<CardYearFee[]> {
  const range = { start: addMonths(today, -LOOKBACK_MONTHS), end: addDays(today, 1) }
  const { rows } = await db.query<Omit<CardLine, 'shown'> & { merchantName: string | null }>(
    `SELECT t.account_id AS "accountId", t.date, t.name, t.merchant_name AS "merchantName",
       t.amount_cents AS "amountCents"
     ${WHOLE_IN_RANGES_SQL} AND a.type = 'credit' AND t.name ~* '\\m(fee|credits?)\\M'`,
    rangeParams([range], false),
  )
  const masks = await accountMasks(db)
  const lines = rows.map((row) => ({
    ...row,
    shown: merchantDisplayName(row, { masks, fallback: 'Credit' }),
  }))
  return cardYearFeesOf(lines, await accountNames(db), today)
}
