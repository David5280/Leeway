// The drill-down behind income against spending: the answer (what a usual
// month keeps), the math (its pay less its spending), then each month, newest first.

import type { DrillDown } from '../drill'
import type { Flows } from '../flows'
import { paths } from '../../routes'

export function flowsDrill(flows: Flows, month: (iso: string) => string): DrillDown {
  const usual = flows.usual
  const kept = usual?.keptCents ?? 0
  const short = kept < 0
  const tone = short ? ('problem' as const) : undefined
  return {
    title: 'Money in and out',
    subtitle: usual
      ? 'A usual month: your pay less your usual spending'
      : 'Shows once Leeway has seen your pay and a few weeks of spending',
    figure: { cents: Math.abs(kept), tone },
    math: {
      terms: [
        {
          label: 'Pay a month',
          value: { cents: usual?.payCents ?? 0, sign: 'change', tone: 'in' },
        },
        { label: 'spending a month', value: { cents: usual?.spentCents ?? 0 }, op: 'minus' },
      ],
      result: {
        label: short ? 'Short a month' : 'Kept a month',
        value: { cents: Math.abs(kept), tone },
      },
      note: usualNote(usual),
    },
    items: {
      title: 'Each month',
      rows: [...flows.months].reverse().map((one) => ({
        key: one.start,
        label: one.current ? `${month(one.start)}, so far` : month(one.start),
        detail: one.keptCents < 0 ? 'Short' : 'Kept',
        value: {
          cents: Math.abs(one.keptCents),
          tone: !one.current && one.keptCents < 0 ? 'problem' : undefined,
        },
      })),
    },
    more: { to: paths.activity(), label: 'Open activity' },
  }
}

/** What the usual month counts, and that its pay is an estimate while it is one. */
function usualNote(usual: Flows['usual']): string {
  const counted =
    'Pay is your paychecks alone; the bars count every dollar in. Spending holds a month’s share of the year’s big purchases, yearly costs and holidays. Transfers between your own accounts count as neither.'
  return usual?.payEstimated
    ? `${counted} Pay is an estimate until your paydays settle into a schedule.`
    : counted
}
