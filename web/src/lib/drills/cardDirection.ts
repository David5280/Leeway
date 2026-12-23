// The drill-down for whether the cards are going down: what was owed when the
// first paycheck landed, plus what went on, less what was paid. Pure.

import type { CardDirection } from '../../pages/plan/cards/directionText'
import type { DrillDown } from '../drill'
import { shortDate } from '../format'

export function cardDirectionDrill(direction: CardDirection, locale: string): DrillDown {
  const { owedCents, startedCents, periods } = direction
  const sumOf = (part: 'chargedCents' | 'paidCents') =>
    periods.reduce((sum, period) => sum + period[part], 0)
  return {
    title: 'Are your cards going down?',
    figure: { cents: owedCents },
    math: {
      terms: [
        {
          label: `Owed on ${shortDate(periods[0]!.start, locale)}`,
          value: { cents: startedCents },
        },
        { label: 'Put on cards', value: { cents: sumOf('chargedCents') }, op: 'plus' },
        { label: 'Paid', value: { cents: sumOf('paidCents') }, op: 'minus' },
      ],
      result: { label: 'Owed now', value: { cents: owedCents } },
      note: 'Interest and fees count as put on. Refunds take charges back. Pending charges join once they post.',
    },
  }
}
