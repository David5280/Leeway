// The drill-downs behind the one spending limit: what is left of it, with
// every category it went to, and where it lands by the end, with each
// category's own budget. Pure.

import type { Budget } from '../../api/client'
import { categoryForecasts } from '../../pages/spending/forecast'
import { paths } from '../../routes'
import type { DrillDown } from '../drill'
import { LIMIT_WORDS, limitPlaces, type SpendingLimit } from '../spendingLimit'
import { categoryItem, spentPath } from './budget'

/** What the limit is, as the first line of its math. */
const LIMIT_TERM: Record<SpendingLimit['by'], string> = {
  plan: 'Your plan leaves to spend',
  budget: 'Your budgets, after goals',
}

/** What the limit is made of and what counts toward it. */
const LIMIT_NOTE: Record<SpendingLimit['by'], string> = {
  plan: "Your plan's essentials and fun money until payday. Every category counts, with a budget or without; bills don't, as the plan pays them on their own.",
  budget: "Every category counts, with a budget or without. Bills with no budget don't.",
}

/** The limit less what was spent, and each category it went to. */
export function limitDrill(limit: SpendingLimit, subtitle: string): DrillDown {
  const { by, limitCents, spentCents, leftCents } = limit
  const over = leftCents < 0
  return {
    title: 'What you can still spend',
    subtitle,
    figure: { cents: Math.abs(leftCents), tone: over ? 'problem' : undefined },
    math: {
      terms: [
        { label: LIMIT_TERM[by], value: { cents: limitCents } },
        { label: 'spent so far', value: { cents: spentCents }, op: 'minus' },
      ],
      result: {
        label: over ? LIMIT_WORDS[by].past : 'Left',
        value: { cents: Math.abs(leftCents), tone: over ? 'problem' : undefined },
      },
      note: LIMIT_NOTE[by],
    },
    items: {
      title: 'Where it went',
      rows: limitPlaces(limit).map(({ key, categoryId, name, cents }) => ({
        key,
        label: name,
        value: { cents },
        to: spentPath(categoryId),
      })),
    },
    more: { to: paths.activity(), label: 'Open all activity' },
  }
}

/** What is spent so far and the rest at the recent rate, with where each budget lands. */
export function limitLandingDrill(
  limit: SpendingLimit,
  budget: Budget,
  money: (cents: number) => string,
): DrillDown {
  const { by, spentCents, projectedCents, limitCents, cumulative, days } = limit
  const over = projectedCents > limitCents
  return {
    title: 'Where your spending lands',
    subtitle: `Day ${cumulative.length} of ${days}`,
    figure: { cents: projectedCents, tone: over ? 'warn' : undefined },
    math: {
      terms: [
        { label: 'Spent so far', value: { cents: spentCents } },
        {
          label: 'the rest at your pace',
          value: { cents: projectedCents - spentCents },
          op: 'plus',
        },
      ],
      result: { label: 'Lands near', value: { cents: projectedCents } },
      note: `The limit is ${money(limitCents)}, from ${LIMIT_WORDS[by].yours}. The rest goes at your last 4 weeks' daily rate, with repeating charges on their own dates.`,
    },
    items: {
      title: "Each budget, in this budget period's days",
      rows: categoryForecasts(budget).map((one) =>
        categoryItem(one.row, `Lands near ${money(one.landsCents)} of ${money(one.budgetCents)}`),
      ),
    },
  }
}
