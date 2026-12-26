// The snapshot's lines read from the money check-in (domain/checkin.ts):
// what can be spent now, the spending limit, this budget period, bills due by payday, debts,
// the money plan, the recent trend and what needs attention. Totals only: no account, bill
// or person is named, since the check-in's own messages can name them. Pure.

import type { Checkin } from '../domain/checkin.js'
import type { AttentionItem } from '../domain/coach.js'
import { LIMIT_SET_BY } from '../domain/limitWords.js'
import { untilWords } from '../domain/spendableNote.js'
import { monthYear } from '../domain/profile/insights.js'
import { CARD_PLAN_NAMES } from '../domain/savings/planNames.js'
import { daysBetween } from '../lib/dates.js'
import { shortDate } from '../lib/words.js'
import { isChatTool } from './tools.js'

type Money = (cents: number) => string

/** How the lines are written: whole amounts in the owner's currency, dates in their language. */
export interface LineFormat {
  money: Money
  locale: string
}

/** How many attention items are named; the rest are counted. */
export const ATTENTION_SHOWN = 3

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** What can be spent now, as the dashboard leads with it, with its note. */
export function spendNowLine({ spendable }: Checkin, { money, locale }: LineFormat): string {
  if (!spendable || spendable.limitedBy === 'none') {
    return `Can spend now: not known (no budget and no checking balance yet), which is not ${money(0)}.`
  }
  const note = spendable.note ? ` ${spendable.note}` : ''
  const lead = `${money(spendable.leadCents)}, ${money(spendable.perDayCents)} a day`
  return `Can spend now: ${lead}, ${untilWords(spendable, locale)}.${note}`
}

/** The one spending limit: what set it, what is spent, left or over, and where it is heading. */
export function limitLine({ limit, today }: Checkin, { money, locale }: LineFormat): string {
  if (!limit) return 'Spending limit: none yet, no paycheck plan is kept and no budgets are set.'
  const dates = `${shortDate(limit.start, locale)} to ${shortDate(limit.end, locale)}`
  const days = plural(daysBetween(today, limit.end) + 1, 'day')
  const spent = `${money(limit.spentCents)} spent of ${money(limit.limitCents)}`
  const stands =
    limit.leftCents < 0 ? `${money(-limit.leftCents)} past it` : `${money(limit.leftCents)} left`
  return `Spending limit (${LIMIT_SET_BY[limit.by]}, ${dates}, ${days} to go): ${spent}, ${stands}; heading for ${money(limit.projectedCents)}.`
}

/** This budget period: all that is spent, bills included, and last period's pace. */
export function periodLine({ budget }: Checkin, { money, locale }: LineFormat): string {
  const dates = `${shortDate(budget.periodStart, locale)} to ${shortDate(budget.periodEnd, locale)}`
  const spent = `${money(budget.spentCents)} spent, bills included`
  const last = `${money(budget.previousSpentToDateCents)} by this day last period`
  return `This budget period (${dates}, ${plural(budget.daysLeft, 'day')} left): ${spent}; ${last}.`
}

/** Bills due by payday, or that none are tracked, so nothing due is not read as nothing owed. */
export function billsDueLine({ bills, cashFlow }: Checkin, { money }: LineFormat): string {
  const cards = cashFlow.cardPayments
  if (bills.count === 0 && cards.count === 0) {
    return 'Bills due by payday: not known, no bills are tracked.'
  }
  if (cards.count === 0) return `Bills due by payday: ${money(cashFlow.billsDueCents)}.`
  const minimums = `${money(cards.minimumCents)} of it ${plural(cards.count, 'card minimum')} from the banks`
  const overdue = cards.overdue ? `, ${cards.overdue} overdue` : ''
  // The statement balance is what clears a card without interest, beyond its minimum.
  const statements =
    cards.statementCents === null
      ? ''
      : ` Paying ${money(cards.statementCents)} of statement balances by their due dates avoids card interest.`
  const untracked = bills.count === 0 ? ' No other bills are tracked.' : ''
  return `Bills due by payday: ${money(cashFlow.billsDueCents)}, ${minimums}${overdue}.${statements}${untracked}`
}

/** What is owed on cards and loans, and when the owner's plan clears the cards. */
export function debtsLine({ debts }: Checkin, { money, locale }: LineFormat): string {
  if (!debts) return 'Debts: no card or loan has a balance.'
  const owed = `${money(debts.owedCents)} owed on cards and loans, ${money(debts.minimumsCents)} a month in minimums`
  const charged =
    debts.interestChargedCents === null
      ? ''
      : `, ${money(debts.interestChargedCents)} interest on the latest statements`
  if (!debts.debtFreeDate) return `Debts: ${owed}${charged}.`
  const when = monthYear(debts.debtFreeDate, locale)
  const interest = `(${money(debts.totalInterestCents)} interest)`
  const free = debts.cardPlan
    ? `cards paid off around ${when} on the owner's plan, ${CARD_PLAN_NAMES[debts.cardPlan]} ${interest}`
    : `debt-free around ${when} paying minimums ${interest}`
  return `Debts: ${owed}${charged}; ${free}.`
}

/** How the plan pays cards beyond their minimums, in a few words. */
const CARD_PLAN_WORDS: Record<Checkin['moneyPlan']['cardPlan'], string> = {
  split: `${CARD_PLAN_NAMES.split} (spare money split between a starter safety fund and cards until the fund is full, then all to cards)`,
  statement: `${CARD_PLAN_NAMES.statement} (each card statement paid in full first)`,
  minimums: `${CARD_PLAN_NAMES.minimums} (cards get only their minimums)`,
}

/** The owner's money plan, which the paycheck split and safe to spend follow. */
export function moneyPlanLine({ moneyPlan }: Checkin, { money }: LineFormat): string {
  const order = moneyPlan.payoffOrder === 'rate' ? 'highest rate first' : 'smallest balance first'
  const cushion =
    moneyPlan.starterCushionCents === 0
      ? 'no starter safety fund'
      : `a ${money(moneyPlan.starterCushionCents)} starter safety fund getting ${moneyPlan.cushionSharePercent}% of what is free while it fills`
  return `Money plan: ${CARD_PLAN_WORDS[moneyPlan.cardPlan]}, ${order}; ${cushion} (get_money_plan compares the plans).`
}

/** Net worth and how it moved over the check-in's window. */
export function trendLine({ netWorth }: Checkin, { money }: LineFormat): string {
  const way = netWorth.changeCents < 0 ? 'down' : 'up'
  const moved =
    netWorth.changeCents === 0 ? 'unchanged' : `${way} ${money(Math.abs(netWorth.changeCents))}`
  const change = `${moved} over ${netWorth.sinceDays} days`
  return `Net worth: ${money(netWorth.netWorthCents)}, ${change}.`
}

/** Each attention topic in a few words, since the item's own message may name an account or bill. */
const TOPIC_WORDS: Record<AttentionItem['topic'], string> = {
  account: 'an account alert',
  bank: 'a bank connection',
  cash: 'cash before payday',
  bill: 'a bill',
  budget: 'a budget',
  goal: 'a goal',
  debt: 'debt details missing',
  cleanup: 'tidying up',
}

/** The tool Chat calls to learn more about an attention item. */
const moreFrom = (tool: string) => (isChatTool(tool) ? tool : 'get_checkin')

/** The most urgent attention items, each with its priority and the tool that tells more. */
export function attentionLine({ attention }: Checkin): string {
  if (attention.length === 0) return 'Needs attention: nothing right now.'
  const shown = attention
    .slice(0, ATTENTION_SHOWN)
    // An item may point at a tool Chat lacks (like update_goal); the check-in tells more instead.
    .map((item) => `${TOPIC_WORDS[item.topic]}, ${item.priority} (${moreFrom(item.tool)})`)
  const more = attention.length - shown.length
  const rest = more > 0 ? `; and ${more} more (get_checkin)` : ''
  return `Needs attention, most urgent first: ${shown.join('; ')}${rest}.`
}

/** Every check-in line, in the order the dashboard tells them. */
export function checkinLines(checkin: Checkin, format: LineFormat): string[] {
  return [
    spendNowLine(checkin, format),
    limitLine(checkin, format),
    periodLine(checkin, format),
    billsDueLine(checkin, format),
    debtsLine(checkin, format),
    // The plan is mostly about paying cards, so it is said only while some are owed.
    ...(checkin.debts ? [moneyPlanLine(checkin, format)] : []),
    trendLine(checkin, format),
    attentionLine(checkin),
  ]
}
