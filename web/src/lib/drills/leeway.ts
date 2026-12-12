// What Leeway's tap-through shows: the math of whichever figure sets what
// you can spend. The server's spendable is the lesser of the room (the
// paycheck plan's spending money, or the budget's before a plan is kept) and
// what is safe to spend from checking, so the drill-down is that one's math:
// the plan's money less what was spent, the budgets less what is spent in
// them and set aside, or checking less the bills before payday. The figure itself is always the budget's, so
// only the sheet waits while the cash flow is read.

import type { Budget, CashFlow } from '../../api/client'
import type { CardDrill } from '../drill'
import { paths } from '../../routes'
import type { SetBy } from '../leewayLead'
import { leewayDrill } from './budget'
import { cashFlowDrill } from './plan'

/** Amounts as the app writes them. */
type Money = (cents: number) => string

/** The cash flow read for the sheet: its data once in, or why it could not be read. */
interface FlowRead {
  data?: CashFlow
  error?: unknown
}

/**
 * The drill-down behind Leeway, titled as Leeway so the sheet answers "what
 * sets it": the cash flow's math when the cash sets it, otherwise the
 * budget's. Until the cash flow is in, or when it fails, the sheet says so.
 */
export function leewayDrillFor(
  setBy: SetBy,
  budget: Budget,
  flow: FlowRead,
  money: Money,
  date: (iso: string) => string,
): CardDrill {
  if (setBy === 'cash') {
    if (!flow.data) {
      return {
        title: 'Your leeway',
        subtitle: 'Set by your cash.',
        loading: 'Loading your cash flow',
        error: flow.error ?? undefined,
      }
    }
    const cash = cashFlowDrill(flow.data, date)
    return {
      ...cash,
      title: 'Your leeway',
      subtitle: `Set by your cash. ${cash.subtitle ?? ''}`.trim(),
      more: { to: paths.plan(), label: 'Open Plan' },
    }
  }
  if (setBy === 'plan') return planDrill(budget)
  const { daysElapsed, days } = budget.period
  return {
    ...leewayDrill(budget, money),
    title: 'Your leeway',
    subtitle: `Set by your budget. Day ${daysElapsed} of ${days}.`,
  }
}

/**
 * The paycheck plan's math: this paycheck's essentials and fun money less
 * what was spent since payday, as the server worked it out, opening on Plan
 * where each line of the plan shows.
 */
function planDrill(budget: Budget): CardDrill {
  // Only a kept paycheck plan sets the figure, so the server's spendable is there.
  const left = budget.spendable!.leadCents
  return {
    title: 'Your leeway',
    subtitle: 'Set by your paycheck plan.',
    figure: { cents: left },
    math: {
      terms: [{ label: 'Spending money left in your paycheck plan', value: { cents: left } }],
      result: { label: 'Your leeway', value: { cents: left } },
      note: "This paycheck's essentials and fun money, less what you've spent since payday.",
    },
    more: { to: paths.plan(), label: 'Open Plan' },
  }
}
