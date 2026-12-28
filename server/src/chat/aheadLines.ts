// The snapshot's lines about where things are heading: the pace the owner
// really spends at, where the check-in's payoff date counts on the budgets,
// and what moved their net worth, which one total hides. Totals only. Pure.

import { CARDS } from '../domain/horizon/ahead.js'
import type { Horizon } from '../domain/horizon/read.js'
import { SWING_CENTS } from '../domain/horizon/swing.js'
import type { WorthMoves } from '../domain/netWorthMoves.js'
import { payoffMonth } from '../domain/payoff.js'
import { monthYear } from '../domain/profile/insights.js'
import { shortDate } from '../lib/words.js'
import type { LineFormat } from './snapshotLines.js'

/** What the lines are written from; null for what there is too little to work out. */
export interface AheadParts {
  horizon: Pick<Horizon, 'today' | 'ahead'>
  moves: WorthMoves | null
}

type UsualMonth = NonNullable<NonNullable<Horizon['ahead']>['usual']>

/** When the cards are gone on what a usual month leaves. */
function cardsWords({ plan }: UsualMonth, today: string, { money, locale }: LineFormat): string {
  const gone = payoffMonth(today, plan?.doneIn[CARDS] ?? null)
  if (!plan || !gone) return 'the cards are never paid off'
  return `the cards are paid off around ${monthYear(gone, locale)} (${money(plan.interestCents)} interest)`
}

/** Where a little less or more spending a month would put that date, when it moves it far; else nothing. */
function swingWords({ swing }: UsualMonth, today: string, { money, locale }: LineFormat): string {
  if (!swing) return ''
  const [less, more] = [swing.spendingLess, swing.spendingMore].map((months) => {
    const gone = payoffMonth(today, months)
    return gone ? monthYear(gone, locale) : 'never'
  })
  return `, a rough date (${money(SWING_CENTS)} a month less spending: ${less}; more: ${more})`
}

/** What a usual month leaves, and what that does to the payoff date; null when it can't be told. */
export function usualLine({ horizon }: AheadParts, format: LineFormat): string | null {
  const { today, ahead } = horizon
  if (!ahead?.usual) return null
  const { monthlyCents } = ahead.usual
  const leaves =
    monthlyCents < 0
      ? `runs ${format.money(-monthlyCents)} short`
      : `leaves ${format.money(monthlyCents)}`
  const month = `As they usually spend, not as budgeted, a month ${leaves}`
  if (!ahead.plan.doneIn[CARDS]) return `${month}.`
  return `${month}, and at that pace ${cardsWords(ahead.usual, today, format)}${swingWords(ahead.usual, today, format)}: give this date beside the plan's (get_horizon says what makes the gap).`
}

/** What the owner's own moves did to it, each with its field. */
const OWN_MOVES = [
  ['put into investments', 'addedCents'],
  ['cash', 'cashCents'],
  ['cards and loans', 'owedCents'],
  ['things owned', 'otherCents'],
] as const

/** What moved net worth, the market apart from what the owner did; null without investments. */
export function movedLine({ moves }: AheadParts, { money, locale }: LineFormat): string | null {
  if (!moves) return null
  const { since, beforeCents, nowCents, marketCents, unseenDeposits } = moves
  const signed = (cents: number) => `${cents < 0 ? '-' : '+'}${money(Math.abs(cents))}`
  const changeCents = nowCents - beforeCents
  const unseen = unseenDeposits ? ' (some may be deposits the bank does not show)' : ''
  const parts = [
    `the market ${signed(marketCents)}${unseen}`,
    ...OWN_MOVES.flatMap(([name, key]) =>
      moves[key] === 0 ? [] : `${name} ${signed(moves[key])}`,
    ),
  ]
  return `Net worth since ${shortDate(since, locale)}: ${signed(changeCents)}, from ${parts.join(', ')} (get_worth_moves).`
}

/** Every line there is enough to write. */
export const aheadLines = (parts: AheadParts, format: LineFormat): string[] =>
  [usualLine(parts, format), movedLine(parts, format)].filter((line) => line !== null)
