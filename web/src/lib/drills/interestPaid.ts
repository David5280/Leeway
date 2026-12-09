// The drill-down for the card interest the banks actually charged over the
// past year: the year's total over its months is the average a month, with
// each month's charge as the trend and what today's balances cost a month
// beside it, so the history and the estimate are never confused. Pure.

import type { Output } from '../../api/client'
import type { DrillDown } from '../drill'
import { paths } from '../../routes'

type InterestPaid = Output<'get_card_interest'>['paid']

/** The year's interest a month on average: the one figure the card and its drill-down share. */
export function averageInterestCents(paid: InterestPaid): number {
  return paid.months.length > 0 ? Math.round(paid.totalCents / paid.months.length) : 0
}

/**
 * `nowCents` is what the cards cost a month at today's balances and APRs,
 * written with `money` so it matches every other amount.
 */
export function interestPaidDrill(
  paid: InterestPaid,
  nowCents: number,
  money: (cents: number) => string,
): DrillDown {
  const averageCents = averageInterestCents(paid)
  const months = paid.months.length
  // The estimate goes in words beside the history, never in its math.
  const today =
    nowCents > 0
      ? ` At today's balances and APRs, the cards cost about ${money(nowCents)} a month.`
      : ''
  return {
    title: "Interest you've paid",
    subtitle: `The past ${months} months`,
    figure: { cents: paid.totalCents },
    math: {
      terms: [
        { label: 'Charged', value: { cents: paid.totalCents } },
        { label: 'Months', value: { text: String(months) }, op: 'dividedBy' },
      ],
      result: { label: 'About a month', value: { cents: averageCents } },
      note: `What the banks charged, read from your card transactions, with this month still running.${today}`,
    },
    trend: {
      points: paid.months.map((month) => ({ date: month.month, cents: month.cents })),
      label: 'Card interest by month',
      description: `The interest your cards charged each month over the past ${months} months.`,
      reference: { cents: averageCents, label: 'Average a month' },
    },
    more: { to: paths.cardPayoff(), label: 'Plan paying the cards off' },
  }
}
