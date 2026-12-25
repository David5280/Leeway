// The drill-down for why each card gets its amount: the money to plan less
// every other job is what the cards get. When the musts outrun the money the
// cards get only their minimums, so those are added up instead. Pure.

import { toCardsCents, takenBefore, type CardShare } from '../../pages/plan/payday/cardSharesText'
import type { TrackedSplit } from '../../pages/plan/payday/splitText'
import type { DrillDown, MathTerm } from '../drill'
import { moneyTerms } from './split'

/** The money to plan, less every other job; to the cent, so it adds up to what the cards get. */
const countDown = (split: TrackedSplit): MathTerm[] =>
  [
    ...moneyTerms(split),
    ...takenBefore(split).map((step): MathTerm => ({
      label: step.label.toLowerCase(),
      value: { cents: step.cents },
      op: 'minus',
    })),
  ].map((term) => ({ ...term, value: { ...term.value, precision: 'cents' } }))

/** Each card's own amount, added up. */
const cardTerms = (cards: CardShare[]): MathTerm[] =>
  cards.map((card, index) => ({
    label: card.name,
    value: { cents: card.amountCents, precision: 'cents' },
    ...(index > 0 && { op: 'plus' as const }),
  }))

export function cardSharesDrill(split: TrackedSplit, cards: CardShare[]): DrillDown {
  const total = { cents: toCardsCents(split), precision: 'cents' } as const
  return {
    title: 'What the cards get',
    figure: total,
    math: {
      terms: split.shortCents > 0 ? cardTerms(cards) : countDown(split),
      result: { label: 'For cards', value: total },
      note: 'Amounts stay as they stood on payday. Leeway never moves money.',
    },
    items: {
      title: 'Each card',
      rows: cards.map((card) => ({
        key: card.accountId,
        label: card.name,
        detail: card.reason,
        value: { cents: card.amountCents, precision: 'cents' },
      })),
    },
  }
}
