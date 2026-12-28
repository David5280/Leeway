// The drill-down for how an investment account has done: what it holds less
// what was put in, then what each holding made. Pure.

import type { Growth } from '../../../../server/src/domain/investments/growth'
import { paths } from '../../routes'
import type { DrillDown } from '../drill'
import { fundName } from '../fundName'
import { holdingGain, type Held } from '../investmentGrowth'

export function growthDrill(name: string, held: Held, growth: Growth): DrillDown {
  const { balanceCents, accountId } = held
  return {
    title: name,
    figure: { cents: balanceCents },
    math: {
      terms: [
        { label: 'It holds', value: { cents: balanceCents } },
        { label: 'what you put in', value: { cents: growth.putInCents }, op: 'minus' },
      ],
      result: {
        label: growth.growthCents < 0 ? 'Lost so far' : 'Grown by',
        value: { cents: growth.growthCents },
      },
      note: 'Money put in, or rolled over from another account, is never growth. Dividends are, whether they were put back in or kept as cash.',
    },
    items: {
      title: 'What each has made',
      rows: held.holdings.flatMap((holding) => {
        const gain = holdingGain(held, holding)
        if (!gain) return []
        return [
          {
            ...{ key: holding.securityId, label: fundName(holding.name) },
            value: { cents: gain.cents, sign: 'change' as const },
          },
        ]
      }),
    },
    more: { to: paths.account(accountId), label: 'Everything about this account' },
  }
}
