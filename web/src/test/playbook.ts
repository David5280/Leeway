// The payday playbook as get_payday_playbook returns it, built from a few
// plain facts: the budgets of the period that just closed, the ideas for
// what was left, and the new paycheck's lines. Every name and amount is
// made up.

import type { CloseOut, LeftoverSuggestion, PaycheckPlan, PlanLine, Playbook } from '../api/client'
import { daysToSpend } from '../../../server/src/domain/cashFlow'
import { toSavings as toSavingsOf } from '../../../server/src/domain/playbook/toSavings'

/** The same day the Plan screen's tests are set on (planning.tsx). */
const TODAY = '2026-11-17'
export const LAST_PAYDAY = '2026-11-13'
export const NEXT_PAYDAY = '2026-11-27'

/** A flexible budget for the close-out: its name, budget and what was spent. */
export interface Budgeted {
  name: string
  budgetCents: number
  spentCents: number
}

/** Groceries and dining under budget by $44 in all. */
export const UNDER_BUDGET: Budgeted[] = [
  { name: 'Groceries', budgetCents: 20_000, spentCents: 16_000 },
  { name: 'Dining', budgetCents: 7_400, spentCents: 7_000 },
]

/** Dining over by enough that spending ran $36 over in all. */
export const OVER_BUDGET: Budgeted[] = [
  { name: 'Groceries', budgetCents: 20_000, spentCents: 19_000 },
  { name: 'Dining', budgetCents: 7_400, spentCents: 12_000 },
]

/**
 * The last pay period closed out from these budgets: Oct 30 to Nov 12, both
 * days included, as the server sends it, so it ends the day before payday.
 */
export function closeOutOf(budgets: Budgeted[]): CloseOut {
  const sum = (pick: (one: Budgeted) => number) => budgets.reduce((s, one) => s + pick(one), 0)
  const budgetedCents = sum((one) => one.budgetCents)
  const spentCents = sum((one) => one.spentCents)
  return {
    by: 'budget',
    start: '2026-10-30',
    end: '2026-11-12',
    days: 14,
    budgetedCents,
    spentCents,
    leftoverCents: budgetedCents - spentCents,
    categories: budgets.map((one) => ({
      categoryId: `cat-${one.name.toLowerCase()}`,
      name: one.name,
      budgetCents: one.budgetCents,
      spentCents: one.spentCents,
      leftCents: one.budgetCents - one.spentCents,
    })),
  }
}

/** A pay period closed out against its own $400 plan, $450 spent, $30 of it not sorted yet. */
export const PAST_PLAN: CloseOut = {
  ...closeOutOf([]),
  by: 'plan',
  budgetedCents: 40_000,
  spentCents: 45_000,
  leftoverCents: -5_000,
  categories: [
    {
      categoryId: 'cat-shopping',
      name: 'Shopping',
      budgetCents: null,
      spentCents: 42_000,
      leftCents: null,
    },
    {
      categoryId: null,
      name: 'Not sorted yet',
      budgetCents: null,
      spentCents: 3_000,
      leftCents: null,
    },
  ],
}

/** The emergency fund first, then a goal due in January, sharing out a $44 leftover. */
export const IDEAS: LeftoverSuggestion[] = [
  {
    kind: 'emergency_fund',
    label: 'Emergency fund',
    amountCents: 3_000,
    reason: 'Your emergency fund is short of its target.',
    targetDate: null,
  },
  {
    kind: 'goal',
    label: 'New laptop',
    amountCents: 1_400,
    reason: 'A goal still to reach.',
    targetDate: '2027-01-15',
  },
]

/** Rent and a phone bill this pay period, a goal and a yearly cost set aside. */
export const LINES: PlanLine[] = [
  {
    kind: 'bill',
    name: 'Rent',
    amountCents: 120_000,
    dueDate: '2026-11-20',
    paid: false,
    overdue: false,
  },
  {
    kind: 'bill',
    name: 'Phone',
    amountCents: 6_000,
    dueDate: '2026-11-14',
    paid: true,
    overdue: false,
  },
  {
    kind: 'set_aside',
    name: 'New laptop',
    amountCents: 10_000,
    dueDate: null,
    paid: false,
    overdue: false,
  },
  {
    kind: 'sinking_fund',
    name: 'Car insurance',
    amountCents: 5_000,
    dueDate: null,
    paid: false,
    overdue: false,
  },
]

/** The new paycheck's plan from these lines; a null paycheck while pay is unknown. */
export function planOf(
  lines: PlanLine[] = LINES,
  paycheckCents: number | null = 210_000,
  more: Partial<PaycheckPlan> = {},
): PaycheckPlan {
  const total = (bill: boolean) =>
    lines.filter((l) => (l.kind === 'bill') === bill).reduce((s, l) => s + l.amountCents, 0)
  const billsCents = total(true)
  const setAsideCents = total(false)
  return {
    paycheckCents,
    periodStart: LAST_PAYDAY,
    nextPayday: NEXT_PAYDAY,
    lines,
    billsCents,
    setAsideCents,
    everydayCents: paycheckCents === null ? null : paycheckCents - billsCents - setAsideCents,
    safeToSpendCents: 45_000,
    // $450 over the 10 days from Nov 17 to payday on Nov 27.
    safePerDayCents: 4_500,
    ...more,
  }
}

type Split = NonNullable<Playbook['split']>
type SplitLine = Split['lines'][number]

/** A line of the split with only what a test cares about set. */
const splitLine = (
  fields: Pick<SplitLine, 'kind' | 'label' | 'amountCents'> & Partial<SplitLine>,
): SplitLine => ({
  reason: `Why ${fields.label}.`,
  accountId: null,
  goalId: null,
  dueDate: null,
  minimumCents: 0,
  interestSavedCents: 0,
  interestCents: 0,
  doneCents: 0,
  done: false,
  ...fields,
})

/**
 * A $2,100 paycheck split part way through the pay period: the phone bill
 * paid and the emergency fund topped up (2 of 4 steps done), $50 of the
 * card's $200 paid, rent not yet, a store card with nothing due until after
 * payday, $250 of the $400 for essentials spent and $60 of the $100 of fun money.
 */
export const SPLIT: Split = {
  version: 5,
  cardPlan: 'split',
  payoffOrder: 'rate',
  starterCushionCents: 100_000,
  cushionSharePercent: 50,
  debtFreeBy: null,
  paycheckCents: 210_000,
  carriedCents: 0,
  shortCents: 0,
  funCategoryIds: ['cat-dining'],
  periodStart: LAST_PAYDAY,
  nextPayday: NEXT_PAYDAY,
  lines: [
    splitLine({ kind: 'bill', label: 'Rent', amountCents: 120_000, dueDate: '2026-11-20' }),
    splitLine({
      kind: 'bill',
      label: 'Phone',
      amountCents: 6_000,
      dueDate: '2026-11-14',
      doneCents: 6_000,
      done: true,
    }),
    splitLine({
      kind: 'debt',
      label: 'Acme Card',
      amountCents: 20_000,
      minimumCents: 4_000,
      interestSavedCents: 300,
      interestCents: 4_000,
      dueDate: '2026-11-24',
      accountId: 'card-a',
      doneCents: 5_000,
    }),
    splitLine({
      kind: 'debt',
      label: 'Store Card',
      amountCents: 0,
      dueDate: '2026-12-02',
      accountId: 'card-b',
    }),
    splitLine({ kind: 'essentials', label: 'Essentials', amountCents: 40_000, doneCents: 25_000 }),
    splitLine({ kind: 'fun', label: 'Fun money', amountCents: 10_000, doneCents: 6_000 }),
    splitLine({
      kind: 'emergency_fund',
      label: 'Emergency fund',
      amountCents: 14_000,
      doneCents: 14_000,
      done: true,
    }),
  ],
}

/**
 * SPLIT gathered into jobs, as the server gathers it (playbook/jobs.ts):
 * $60 of $1,260 in bills paid, $50 of $200 to the card, the $140 fund saved,
 * and $310 of the $500 to spend spent.
 */
export const SPLIT_JOBS: Playbook['jobs'] = [
  { kind: 'bills', cents: 126_000, doneCents: 6_000 },
  { kind: 'debt', cents: 20_000, doneCents: 5_000 },
  { kind: 'saving', cents: 14_000, doneCents: 14_000 },
  { kind: 'spending', cents: 50_000, doneCents: 31_000 },
]

interface PlaybookFacts {
  budgets?: Budgeted[] | null
  ideas?: LeftoverSuggestion[]
  plan?: PaycheckPlan
  justPaid?: boolean
  paydayEstimate?: boolean
  /** The day it is read, for a notice in the few days after payday. */
  today?: string
  split?: Split | null
  /** The plan in jobs, as the server gathers it; SPLIT's with a split, else none. */
  jobs?: Playbook['jobs']
  /** The next paycheck's plan, read early in the last days before it lands. */
  ahead?: Playbook['ahead']
  /** What to move into savings; by default as the server reads it from the split and jobs. */
  toSavings?: Playbook['toSavings']
}

/** The playbook from these facts; budgets null means no pay schedule is known. */
export function playbookOf({
  budgets = UNDER_BUDGET,
  ideas = [],
  plan = planOf(),
  justPaid = false,
  paydayEstimate = false,
  today = TODAY,
  split = null,
  jobs = split ? SPLIT_JOBS : [],
  ahead = null,
  toSavings = toSavingsOf(split, jobs),
}: PlaybookFacts = {}): Playbook {
  return {
    today,
    lastPayday: budgets ? LAST_PAYDAY : null,
    justPaid,
    nextPayday: NEXT_PAYDAY,
    daysToSpend: daysToSpend(today, NEXT_PAYDAY),
    paydaySource: 'pay_period',
    paydayEstimate,
    closeOut: budgets ? closeOutOf(budgets) : null,
    suggestions: ideas,
    plan,
    split,
    // A test of the cards adds its own (test/cardShares.ts).
    cards: [],
    jobs,
    toSavings,
    ahead,
  }
}
