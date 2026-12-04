// The drill-down for the interest a card plan saves: what Minimums only would
// cost in interest, less what the chosen plan costs, then each card under the
// chosen plan. Pure: it takes what the card payoff page already read.

import type { Output } from '../../api/client'
import type { DrillDown } from '../drill'

type Option = NonNullable<Output<'get_money_plan'>>['options'][number]

/** The plans' names as the page shows them, so the sheet reads the same. */
interface Names {
  plan: string
  minimums: string
}

/** Interest saved under `option` against `minimums`, with `clear` saying when each card is clear. */
export function cardPayoffDrill(
  option: Option,
  minimums: Option,
  names: Names,
  clear: (debt: Option['outlook']['debts'][number]) => string,
  note: string,
): DrillDown {
  const saved = option.outlook.interestSavedCents
  const { debts } = option.outlook
  return {
    title: 'Interest saved',
    subtitle: `${names.plan} against ${names.minimums}`,
    figure: { cents: saved, tone: 'in' },
    math: {
      terms: [
        {
          label: `Interest under ${names.minimums}`,
          value: { cents: minimums.outlook.totalInterestCents },
        },
        {
          label: `interest under ${names.plan}`,
          value: { cents: option.outlook.totalInterestCents },
          op: 'minus',
        },
      ],
      result: { label: 'Interest saved', value: { cents: saved, tone: 'in' } },
      note,
    },
    ...(debts.length > 0 && {
      items: {
        title: `Your cards under ${names.plan}`,
        rows: debts.map((debt) => ({
          key: debt.id,
          label: debt.name,
          detail: clear(debt),
          value: { cents: debt.interestCents },
        })),
      },
    }),
  }
}
