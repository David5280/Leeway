// Drill-downs for planning figures: cash until payday, net worth and the top
// merchants. Pure: each takes what its card already read and returns a
// DrillDown for DrillSheet.

import type { CashFlow, NetWorth, Output } from '../../api/client'
import { dueBeforePayday, dueKey, duePath, dueWords, type DueBeforePayday } from '../billsDue'
import { shortTone } from '../cashPath'
import type { DrillDown } from '../drill'
import { startReference, worthChange } from '../worth'
import { paths } from '../../routes'
import { sumTerms } from './sumTerms'

type Merchants = Output<'top_merchants'>

/** When the cash runs to: payday, a projected payday, or the period's end. */
function untilLabel(flow: CashFlow, date: (iso: string) => string): string {
  if (flow.paydaySource === 'period_end')
    return `To ${date(flow.nextPayday)}, when the budget period ends`
  return flow.paydayEstimate
    ? `Payday about ${date(flow.nextPayday)}, a best guess until more paychecks come`
    : `Payday ${date(flow.nextPayday)}`
}

/** Why the cash falls short: the bills, the overdraft, or both. */
function shortNote(flow: CashFlow): string {
  if (flow.billsDueCents === 0) return 'An overdrawn account needs this much to get back to zero.'
  const due = dueWords(flow.billsDue)
  const owed = flow.overdraftCents > 0 ? `The ${due} and the overdraft` : `The ${due}`
  // Against a guessed payday some of those bills may fall after pay comes.
  return flow.paydayEstimate
    ? `${owed} due before payday may come to more than checking holds.`
    : `${owed} due before payday come to more than checking holds.`
}

/** When a due item is due, and the card a bill goes on. */
function dueDetail(due: DueBeforePayday, date: (iso: string) => string): string {
  if (due.overdue) return 'No payment found yet'
  return due.cardName ? `Due ${date(due.dueDate)}, on ${due.cardName}` : `Due ${date(due.dueDate)}`
}

/** A term taken away, left out when it is nothing. */
const minus = (label: string, cents: number) =>
  cents > 0 ? [{ label, value: { cents }, op: 'minus' as const }] : []

/**
 * What the terms come to: safe to spend, or below zero how far they outrun
 * checking, said for the bills alone while those already do.
 */
function cashResult(flow: CashFlow): Pick<NonNullable<DrillDown['math']>, 'result' | 'note'> {
  if (flow.shortfallCents > 0) {
    return {
      result: { label: 'Short by', value: { cents: flow.shortfallCents, tone: shortTone(flow) } },
      note: shortNote(flow),
    }
  }
  if (flow.uncoveredCents > 0) {
    return {
      result: { label: 'Short by', value: { cents: flow.uncoveredCents } },
      note: 'Nothing is safe to spend until payday: all of checking is already spoken for.',
    }
  }
  return {
    result: { label: 'Safe to spend', value: { cents: flow.safeCents } },
    note: 'Day-to-day spending until payday comes out of this. Savings is not counted.',
  }
}

/**
 * Safe to spend until payday: checking, less the bills and card payments due
 * first, any overdraft, what was put on cards since the last payday, the bills
 * still to go on them and what the money plan still holds for cards, savings
 * and later bills, the same terms the server takes away (cashFlow.ts).
 */
export function cashFlowDrill(flow: CashFlow, date: (iso: string) => string): DrillDown {
  const overdraft = minus('to bring an overdraft back to zero', flow.overdraftCents)
  // Short of the bills already, what comes after them changes nothing.
  const after =
    flow.shortfallCents > 0
      ? []
      : [
          ...minus(
            `still owed on card charges since ${date(flow.cardChargesSince)}`,
            flow.cardChargesCents,
          ),
          ...minus('bills that still go on your cards', flow.cardBillsCents),
          ...minus('your plan holds for cards, savings and later bills', flow.planHeldCents),
        ]
  const due = dueWords(flow.billsDue)
  const listed = dueBeforePayday(flow)
  const bills = {
    label: `${due} due before payday`,
    value: { cents: flow.billsDueCents },
    op: 'minus' as const,
  }
  // No checking balance yet: unknown, never $0 in checking and $0 safe to spend.
  const unknown = { text: 'Not known yet' }
  const math: DrillDown['math'] = !flow.cashKnown
    ? {
        terms: [{ label: 'In checking', value: unknown }, bills],
        result: { label: 'Safe to spend', value: unknown },
        note: "Checking's balance isn't known yet, so what is safe to spend isn't either.",
      }
    : {
        terms: [
          { label: 'In checking', value: { cents: flow.cashCents } },
          bills,
          ...overdraft,
          ...after,
        ],
        ...cashResult(flow),
      }
  return {
    title: 'Until payday',
    subtitle: untilLabel(flow, date),
    // The figure is the answer the math comes to.
    figure: math.result.value,
    math,
    items:
      listed.length > 0
        ? {
            title: `${due[0]!.toUpperCase()}${due.slice(1)} due before payday`,
            rows: listed.map((bill) => ({
              key: dueKey(bill),
              label: bill.name,
              detail: dueDetail(bill, date),
              value: { cents: bill.amountCents },
              // A card's payment opens the card; a bill, the bills list.
              to: bill.accountId ? duePath(bill) : paths.bills(),
            })),
          }
        : undefined,
    more: { to: paths.plan(), label: 'Open Plan' },
  }
}

/** What is owned, less what is owed, with its year as the trend. */
export function netWorthDrill(worth: NetWorth): DrillDown {
  const negative = worth.netWorthCents < 0
  return {
    title: 'Net worth',
    figure: { cents: worth.netWorthCents, tone: negative ? 'problem' : undefined },
    math: {
      terms: [
        { label: 'What you own', value: { cents: worth.assetsCents } },
        { label: 'what you owe', value: { cents: worth.liabilitiesCents }, op: 'minus' },
      ],
      result: {
        label: 'Net worth',
        value: { cents: worth.netWorthCents, tone: negative ? 'problem' : undefined },
      },
      note: 'Accounts you ignore for budgets are left out.',
    },
    trend:
      worth.history.length > 1
        ? {
            points: worth.history.map((point) => ({
              date: point.date,
              cents: point.netWorthCents,
            })),
            label: 'Net worth over the last year',
            description: 'What you own less what you owe, each day a balance changed.',
            reference: startReference(worthChange(worth)),
          }
        : undefined,
    more: { to: paths.wealth(), label: 'Open net worth' },
  }
}

/** The merchants spent at most this period, added up. */
export function merchantsDrill(merchants: Merchants): DrillDown {
  const total = merchants.reduce((sum, one) => sum + one.spentCents, 0)
  return {
    title: 'Top merchants',
    figure: { cents: total },
    math: {
      terms: sumTerms(
        merchants.map(({ merchant, spentCents }) => ({ label: merchant, cents: spentCents })),
        'No spending yet',
      ),
      result: { label: 'Spent at these merchants', value: { cents: total } },
      note: 'Lines the bank sent with no readable merchant are left out.',
    },
    items:
      merchants.length > 0
        ? {
            title: 'Merchants',
            rows: merchants.map((one) => ({
              key: one.merchant,
              label: one.merchant,
              detail: `${one.count} ${one.count === 1 ? 'charge' : 'charges'}`,
              value: { cents: one.spentCents },
            })),
          }
        : undefined,
    more: { to: paths.activity(), label: 'See the transactions' },
  }
}
