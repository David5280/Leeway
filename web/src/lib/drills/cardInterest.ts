// The drill-downs for what credit card balances cost in interest: one card's
// balance times its APR over a year, and every card's added up. Pure.

import type { DrillDown, MathTerm } from '../drill'
import { percentText } from '../money'
import { paths } from '../../routes'

/** Why the interest is an estimate, and when it is not charged at all. */
const ESTIMATE_NOTE =
  "An estimate, since the bank counts interest on each day's balance. Paying the balance in full by the due date usually costs no interest. Promo rates and when they end aren't tracked, so update the APR when yours changes."

/** A card's interest: what is owed, times the APR (written as `locale` writes it), over twelve months. */
export function cardInterestDrill(
  card: {
    name: string
    balanceCents: number
    aprPercent: number
    monthlyInterestCents: number
  },
  locale: string,
): DrillDown {
  return {
    title: 'Interest on this card',
    subtitle: card.name,
    figure: { cents: card.monthlyInterestCents },
    math: {
      terms: [
        { label: 'Owed', value: { cents: card.balanceCents } },
        { label: 'APR', value: { text: percentText(card.aprPercent, locale) }, op: 'times' },
        { label: 'A year', value: { text: '12 months' }, op: 'dividedBy' },
      ],
      result: { label: 'Interest a month, about', value: { cents: card.monthlyInterestCents } },
      note: ESTIMATE_NOTE,
    },
    more: { to: paths.cardPayoff(), label: 'Change the APR, or plan paying it off' },
  }
}

/** One card as the total counts it: a card with no APR yet has no interest figure. */
interface CostCard {
  id: string
  name: string
  balanceCents: number
  aprPercent: number | null
  monthlyInterestCents: number | null
}

/** The note's last words on cards with no APR yet, or none when every card has one. */
function missingAprWords(count: number): string {
  if (count === 0) return ''
  if (count === 1) return ' One card has no APR yet, so it is left out.'
  return ` ${count} cards have no APR yet, so they are left out.`
}

/**
 * Every card's interest a month added up, each card's balance and APR beside
 * it. A card with no APR yet is listed but left out of the sum, and the note
 * says so.
 */
export function cardsCostDrill(
  total: { cards: readonly CostCard[]; monthlyInterestCents: number; missingApr: number },
  locale: string,
  money: (cents: number) => string,
): DrillDown {
  const priced = total.cards.filter((card) => card.monthlyInterestCents !== null)
  const terms: MathTerm[] = priced.map((card, i) => ({
    label: card.name,
    value: { cents: card.monthlyInterestCents! },
    ...(i > 0 && { op: 'plus' as const }),
  }))
  return {
    title: 'What your cards cost a month',
    figure: { cents: total.monthlyInterestCents },
    math: {
      terms,
      result: { label: 'Interest a month, about', value: { cents: total.monthlyInterestCents } },
      note: `${ESTIMATE_NOTE}${missingAprWords(total.missingApr)}`,
    },
    items: {
      title: 'Each card',
      rows: total.cards.map((card) => ({
        key: card.id,
        label: card.name,
        detail:
          card.aprPercent === null
            ? `${money(card.balanceCents)} owed, no APR yet`
            : `${money(card.balanceCents)} owed at ${percentText(card.aprPercent, locale)}`,
        value: { cents: card.monthlyInterestCents ?? 0 },
      })),
    },
    more: { to: paths.cardPayoff(), label: 'Change an APR, or see every debt' },
  }
}
