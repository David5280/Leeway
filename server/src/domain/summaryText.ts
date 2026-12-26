// The summary on the dashboard, written from the check-in in plain
// words. Pure: the check-in comes in, sentences come out, nothing is read here.
// It is always available, and it is the fallback when an AI writer is off or fails.

import { daysBetween } from '../lib/dates.js'
import { periodWord, shortDate } from '../lib/words.js'
import type { AccountAlert } from './accountAlerts.js'
import type { Checkin } from './checkin.js'
import { limitPeriodWord, PAST_LIMIT } from './limitWords.js'
import type { Settings } from './settings.js'
import { roomLeads } from './spendable.js'
import { spendableNote, untilWords, type NoteFacts } from './spendableNote.js'

/** A headline and a few short points, the shape every summary writer returns. */
export interface SummaryText {
  headline: string
  points: string[]
}

type Money = (cents: number) => string

/** The most points the dashboard shows, so the summary stays a glance. */
export const MAX_POINTS = 4

/** How a point counts alerts it does not spell out; Heads up and the weekly email list them all. */
export const MORE_ALERTS_ENDING = 'in Heads up on the dashboard.'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** Words for the period the owner budgets by, and how dates are written. */
interface Words {
  word: string
  locale: string
}

/**
 * One sentence on the spending limit: past it, heading past it, on track, or
 * none set yet. `onTrack` opens the on-track sentence, so it can read as a
 * point under an alert.
 */
function limitSentence(
  checkin: Checkin,
  money: Money,
  { word, locale }: Words,
  onTrack = "You're on track",
): string {
  const { limit, budget, spendable } = checkin
  if (!limit) {
    return `You've spent ${money(budget.spentCents)} this ${word}. Set budgets to see what's left.`
  }
  const trouble = pastLimit(checkin, limit, money) ?? headingPast(limit, money, word)
  if (trouble) return trouble
  // The limit has more room than checking can cover: the cash is what can be spent.
  // While the limit leads, an overdraft's line is a point of its own instead.
  const cashLine = cashNote(checkin, money, locale)
  if (cashLine && !(spendable && roomLeads(spendable))) return cashLine
  const left = money(limit.leftCents)
  const perDay = spendable ? `, about ${money(spendable.perDayCents)} a day` : ''
  if (limit.by === 'plan') {
    return `${onTrack}: ${left} left to spend from this paycheck${perDay} until payday.`
  }
  const afterGoals =
    budget.setAsideCents > 0 ? ` after ${money(budget.setAsideCents)} set aside for goals` : ''
  // The days that money a day is spread over, when it is known (spendable.ts).
  const spread = plural(spendable?.daysToSpend ?? budget.daysToSpend, 'day', 'days')
  return `${onTrack}: ${left} left${afterGoals}${perDay} for ${spread}.`
}

type Limit = NonNullable<Checkin['limit']>

/** Spending past the limit, or only into what goals set aside of the budgets; null while some is left. */
function pastLimit({ today, budget }: Checkin, limit: Limit, money: Money): string | null {
  const pastCents = -limit.leftCents
  if (pastCents <= 0) return null
  if (limit.by === 'budget' && pastCents <= budget.setAsideCents) {
    return `Spending has dipped ${money(pastCents)} into what you set aside for goals.`
  }
  const days = plural(daysBetween(today, limit.end) + 1, 'day', 'days')
  return `You're ${money(pastCents)} ${PAST_LIMIT[limit.by]} with ${days} to go.`
}

/** Heading past the limit by its end, the same landing the Spending page shows; null when it holds. */
function headingPast(limit: Limit, money: Money, word: string): string | null {
  const pastCents = limit.projectedCents - limit.limitCents
  if (pastCents <= 0) return null
  const period = limitPeriodWord(limit.by, word)
  return `At this pace you'd finish the ${period} ${money(pastCents)} ${PAST_LIMIT[limit.by]}.`
}

/**
 * The alert that outranks the budget: an overdrawn account or a card over its
 * limit. Alerts arrive most serious first, so it can only be the first one.
 */
export function urgentAlert({ alerts }: Checkin): AccountAlert | null {
  const [first] = alerts
  return first?.severity === 'urgent' ? first : null
}

/**
 * The headline: an overdrawn account or a card over its limit comes first,
 * since spending can be on track while an account is below zero. Otherwise,
 * how the period is going.
 */
export function headline(checkin: Checkin, money: Money, words: Words): string {
  return urgentAlert(checkin)?.summary ?? limitSentence(checkin, money, words)
}

/**
 * The most serious account alert, naming the account the way the rest of the
 * app does. When the headline already carries that alert, this only counts the rest.
 */
function alertPoint(checkin: Checkin): string | null {
  const [first, ...rest] = checkin.alerts
  if (!first) return null
  const more =
    rest.length === 0
      ? null
      : `${plural(rest.length, 'more account alert is', 'more account alerts are')} ${MORE_ALERTS_ENDING}`
  if (urgentAlert(checkin)) return more
  return more ? `${first.summary} ${more}` : first.summary
}

/** How the spending limit is going, as a point once an urgent alert has taken the headline. */
function limitPoint(checkin: Checkin, money: Money, words: Words): string | null {
  if (!urgentAlert(checkin)) return null
  return limitSentence(checkin, money, words, 'Your spending is on track')
}

/** How many other things the Heads up list says need doing today, if any. */
function urgentPoint({ attention }: Checkin): string | null {
  // Account alerts have their own point above.
  const now = attention.filter((item) => item.priority === 'now' && item.topic !== 'account').length
  if (now === 0) return null
  return `${plural(now, 'thing needs', 'things need')} you today. See Heads up.`
}

/**
 * The spendable note (spendable.ts) in the summary's own money format: the
 * cash falling short, or the budget having more room than the cash.
 */
export function cashNote(checkin: Checkin, money: Money, locale: string): string | null {
  const { spendable, cashFlow, budget } = checkin
  // Without a budget period to compare, the cash alone leads, and can still fall short.
  const facts: NoteFacts = spendable
    ? { ...spendable, afterGoals: budget.setAsideCents > 0 }
    : {
        ...spendableOf(cashFlow),
        ...cashFlow,
        budgetLeftCents: null,
        planLeftCents: null,
        limitedBy: 'cash',
        afterGoals: false,
      }
  return spendableNote(facts, money, locale)
}

/** Safe to spend until payday, unless a line already said what the cash allows. */
function cashPoint(
  checkin: Checkin,
  money: Money,
  locale: string,
  said: (string | null)[],
): string | null {
  const { cashFlow, today } = checkin
  // No checking balance means nothing worth saying about payday.
  if (!cashFlow.cashKnown) return null
  const note = cashNote(checkin, money, locale)
  if (note) return said.includes(note) ? null : note
  // While the limit leads, its own line already said what can be spent;
  // the cash behind it would read as a second, larger figure to spend.
  if (checkin.spendable && roomLeads(checkin.spendable)) return null
  const days = daysBetween(today, cashFlow.nextPayday)
  const until = days <= 0 ? 'until payday today' : untilWords(spendableOf(cashFlow), locale)
  return `${money(cashFlow.safeCents)} is safe to spend ${until}, after bills.`
}

/** The payday facts of a cash flow, as the words for it read them. */
const spendableOf = (cashFlow: Checkin['cashFlow']) => ({
  payday: cashFlow.nextPayday,
  paydaySource: cashFlow.paydaySource,
  paydayEstimate: cashFlow.paydayEstimate,
})

function pacePoint({ budget }: Checkin, money: Money, word: string): string | null {
  const diff = budget.spentCents - budget.previousSpentToDateCents
  // Without last period's spending there is nothing to compare against.
  if (budget.previousSpentToDateCents === 0 || diff === 0) return null
  return `You've spent ${money(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than at this point last ${word}.`
}

/** The goal most worth a line: late, then behind, then ready to buy, then closest to done. */
function goalPoint({ goals }: Checkin, money: Money, locale: string): string | null {
  const late = goals.find((g) => g.status === 'past_due')
  if (late) return `${late.name} passed its date with ${money(late.remainingCents)} still to go.`
  const behind = goals.find((g) => g.status === 'in_progress' && g.onTrack === false)
  if (behind?.targetDate) {
    return `${behind.name} is behind pace for ${shortDate(behind.targetDate, locale)}.`
  }
  const ready = goals.find((g) => g.status === 'reached' && g.kind === 'purchase')
  if (ready)
    return `${ready.name} is fully saved and ready ${ready.forTrip ? 'for the trip' : 'to buy'}.`
  // The goal closest to done is the encouraging one to mention.
  const open = goals.filter((g) => g.status === 'in_progress')
  const closest = open.sort((a, b) => b.percent - a.percent)[0]
  if (!closest) return null
  return `${closest.name} is ${closest.percent}% of the way there.`
}

function netWorthPoint({ netWorth }: Checkin, money: Money): string | null {
  if (netWorth.changeCents === 0) return null
  const way = netWorth.changeCents > 0 ? 'up' : 'down'
  return `Net worth is ${way} ${money(Math.abs(netWorth.changeCents))} over the last ${netWorth.sinceDays} days.`
}

/** The summary in Leeway's own words, most useful points first. */
export function plainSummary(
  checkin: Checkin,
  settings: Pick<Settings, 'period' | 'locale'>,
  money: Money,
): SummaryText {
  const word = periodWord(settings.period.kind)
  const words = { word, locale: settings.locale }
  const top = headline(checkin, money, words)
  const limitLine = limitPoint(checkin, money, words)
  const points = [
    alertPoint(checkin),
    limitLine,
    urgentPoint(checkin),
    // The cash line is left out when the headline or limit line already said it.
    cashPoint(checkin, money, settings.locale, [top, limitLine]),
    pacePoint(checkin, money, word),
    goalPoint(checkin, money, settings.locale),
    netWorthPoint(checkin, money),
  ].filter((point): point is string => point !== null)
  return { headline: top, points: points.slice(0, MAX_POINTS) }
}

/**
 * The summary without the lines an alert list beside it already says, for
 * the weekly email and the dashboard's Heads up. Leeway's own summary leads
 * with the worst alert, in its headline or first point, and counts the rest;
 * those lists show every alert instead. When the headline was an alert, the
 * next line takes its place.
 */
export function withoutAlertLines(summary: SummaryText, alerts: string[]): SummaryText {
  const repeatsAlerts = (line: string) =>
    alerts.some((alert) => line.startsWith(alert)) || line.endsWith(MORE_ALERTS_ENDING)
  const [headline = summary.headline, ...points] = [summary.headline, ...summary.points].filter(
    (line) => !repeatsAlerts(line),
  )
  return { headline, points }
}
