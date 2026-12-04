// The drill-down behind what subscriptions cost a year: what they come to a
// month, times twelve, with each one's month listed under it. A subscription
// billed yearly or quarterly is spread over the months, so all of them
// compare. Pure.

import type { Subscriptions } from '../../pages/subscriptions/summary'
import { BILL_CADENCES } from '../../pages/plan/text'
import { paths } from '../../routes'
import type { DrillDown } from '../drill'

/** Subscriptions a year: a month of them times twelve, each one listed. */
export function subscriptionsDrill(subs: Subscriptions): DrillDown {
  return {
    title: 'Subscriptions a year',
    figure: { cents: subs.yearlyCents },
    math: {
      terms: [
        { label: 'A month of subscriptions', value: { cents: subs.monthlyCents } },
        { label: 'months', value: { text: '12' }, op: 'times' },
      ],
      result: { label: 'A year', value: { cents: subs.yearlyCents } },
      note: "Each one's cost is spread over the months, so yearly and monthly ones compare.",
    },
    items: {
      title: 'Each a month',
      rows: subs.list.map((one) => ({
        key: one.bill.id,
        label: one.bill.name,
        detail: BILL_CADENCES[one.bill.cadence],
        value: { cents: one.monthlyCents },
        to: paths.bills(one.bill.id),
      })),
    },
    more: { to: paths.bills(), label: 'Open Bills' },
  }
}
