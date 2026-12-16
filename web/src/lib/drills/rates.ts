// The drill-down behind the savings rate: the usual month as the answer,
// saved a month out of pay a month as the math (the server's one figure, the
// same the profile and the check-in quote), what was counted, then each
// month, newest first. Pure.

import type { DrillDown, MathTerm } from '../drill'
import { reachedTarget, whyNotKnown, type SavingsRates } from '../rates'
import { paths } from '../../routes'

/** Saved a month divided by pay a month, or what is missing before both are known. */
function rateTerms(usual: SavingsRates['usual']): MathTerm[] {
  if (usual === null) return [{ label: 'Saved out of pay', value: { text: 'Not known yet' } }]
  return [
    { label: 'Saved a month', value: { cents: usual.savedMonthlyCents } },
    { label: 'Pay a month', value: { cents: usual.payMonthlyCents }, op: 'dividedBy' },
  ]
}

export function savingsRateDrill(
  rates: SavingsRates,
  month: (iso: string) => string,
  money: (cents: number) => string,
): DrillDown {
  const usual = rates.usual
  const figure = { text: usual === null ? 'Not known yet' : `${usual.percent}%` }
  return {
    title: 'Savings rate',
    subtitle:
      usual === null
        ? 'Shows once both pay and saving do'
        : 'A usual month: what you save a month out of your pay a month',
    figure,
    math: {
      terms: rateTerms(usual),
      result: { label: 'Usual month', value: figure },
      note: rates.note,
    },
    items: {
      title: 'Each month',
      rows: [...rates.months].reverse().map((one) => ({
        key: one.start,
        label: one.current ? `${month(one.start)}, so far` : month(one.start),
        detail:
          one.percent === null
            ? whyNotKnown(one, money)
            : `${money(one.savedCents)} of ${money(one.payCents)}`,
        value: {
          text: one.percent === null ? 'Not known' : `${one.percent}%`,
          tone: reachedTarget(one, rates.targetPercent) ? ('in' as const) : undefined,
        },
      })),
    },
    more: { to: paths.retirement(), label: 'Add money taken from pay' },
  }
}
