// The money plan for tests (get_money_plan): two cards, Acme Card at 28% and
// Beta Card at 22%, with $2,000 of statements, compared under each plan.

import type { CardPlan, MoneyPlan, PlanOption } from '../pages/plan/cards/planText'

type Outlook = PlanOption['outlook']

/** What the cards owe at the start: $2,000 of statements. */
export const OWED_CENTS = 200_000

/** The months every plan's chart covers, as the server sends them: two years. */
export const CHART_MONTHS = 24

/**
 * What is owed month by month over the chart, falling evenly to nothing in
 * `months` (still owing at the chart's end when that is longer).
 */
export function owedPath(months: number): number[] {
  const shown = Math.min(months, CHART_MONTHS)
  return Array.from({ length: shown + 1 }, (_, month) =>
    Math.round(OWED_CENTS * (1 - month / months)),
  )
}

/** One plan as the server works it out, with Acme paid off first. */
export function planOption(cardPlan: CardPlan, fields: Partial<PlanOption> = {}): PlanOption {
  const outlook: Outlook = {
    cardPlan,
    months: 8,
    debtFreeDate: '2027-08-02',
    totalInterestCents: 31_000,
    interestSavedCents: 120_000,
    firstMonthCents: 70_000,
    owedByMonth: owedPath(8),
    debts: [
      {
        id: 'card-acme',
        name: 'Acme Card',
        months: 5,
        interestCents: 21_000,
        paidOffDate: '2027-05-02',
      },
      {
        id: 'card-beta',
        name: 'Beta Card',
        months: 8,
        interestCents: 10_000,
        paidOffDate: '2027-08-02',
      },
    ],
  }
  return {
    cardPlan,
    toCardsCents: 59_100,
    toCushionCents: 59_100,
    toBillsCents: 60_000,
    toSpendingCents: 121_800,
    statementsLeftCents: 140_900,
    safeCents: 292_400,
    leadCents: 145_500,
    outlook,
    ...fields,
  }
}

/** Split with savings in 8 months, Pay statements in full in 6 but short this paycheck, Minimum payments in 4 years. */
export function moneyPlan(fields: Partial<MoneyPlan> = {}): MoneyPlan {
  const withSavings = planOption('split')
  return {
    choice: {
      cardPlan: 'split',
      payoffOrder: 'rate',
      starterCushionCents: 100_000,
      cushionSharePercent: 50,
      debtFreeBy: null,
    },
    debtFreeGoal: null,
    paycheckCents: 250_000,
    carriedCents: 50_000,
    options: [
      planOption('minimums', {
        toCardsCents: 5_000,
        toCushionCents: 113_200,
        statementsLeftCents: 195_000,
        outlook: {
          ...withSavings.outlook,
          cardPlan: 'minimums',
          months: 48,
          debtFreeDate: '2030-12-02',
          totalInterestCents: 151_000,
          interestSavedCents: 0,
          owedByMonth: owedPath(48),
        },
      }),
      planOption('statement', {
        toCardsCents: 118_200,
        toCushionCents: 0,
        statementsLeftCents: 81_800,
        outlook: {
          ...withSavings.outlook,
          cardPlan: 'statement',
          months: 6,
          debtFreeDate: '2027-06-02',
          totalInterestCents: 25_000,
          interestSavedCents: 126_000,
          owedByMonth: owedPath(6),
        },
      }),
      withSavings,
    ],
    ...fields,
  }
}
