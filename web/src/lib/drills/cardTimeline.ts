// The drill-down for when each card is paid off under the chosen plan: each
// card's interest until it is paid off adds up to the plan's interest, and how
// the months are counted is said in words, since they come from paying the
// cards month by month rather than from one sum. Pure: it takes what the card
// payoff page already read, and its words for the plan and each card.

import type { Output } from '../../api/client'
import type { DrillDown, MathTerm } from '../drill'

type Option = NonNullable<Output<'get_money_plan'>>['options'][number]
type Debt = Option['outlook']['debts'][number]

/** The page's own words, so the sheet reads the same as the card. */
interface Words {
  /** The plan's name: "Pay statements in full". */
  plan: string
  /** What the plan does with the money, from the page's plan list. */
  about: string
  /** When every card is paid off: "Cards paid off Jan 2028". */
  debtFree: string
  /** When one card is paid off: "Paid off May 2027". */
  paidOff: (debt: Debt) => string
}

/** How the months are counted, the same for every plan. */
const MONTHS_NOTE =
  'Each month, every card is charged its APR on what it still owes and gets at least its minimum payment; the months run until each balance reaches zero.'

export function cardTimelineDrill(option: Option, words: Words): DrillDown {
  const { debts, totalInterestCents } = option.outlook
  const terms: MathTerm[] = debts.map((debt, i) => ({
    label: `${debt.name} interest`,
    value: { cents: debt.interestCents },
    ...(i > 0 && { op: 'plus' as const }),
  }))
  return {
    title: 'When each card is paid off',
    subtitle: words.plan,
    figure: { text: words.debtFree },
    math: {
      terms,
      result: { label: `Interest under ${words.plan}`, value: { cents: totalInterestCents } },
      note: `${MONTHS_NOTE} ${words.about}`,
    },
    items: {
      title: 'In the order each is paid off',
      rows: debts.map((debt) => ({
        key: debt.id,
        label: debt.name,
        detail: words.paidOff(debt),
        value: { cents: debt.interestCents },
      })),
    },
  }
}
