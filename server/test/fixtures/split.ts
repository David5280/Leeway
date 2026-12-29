// Made-up facts for the paycheck split's tests (playbookSplit*.test.ts).

import type { SplitDebt, SplitFacts } from '../../src/domain/playbook/split.js'
import type { PlanChoice } from '../../src/domain/savings/planSettings.js'
import type { SentToday } from '../../src/domain/savings/sentToday.js'

/** A card at 24.99% with $50 due before payday. */
export const CARD: SplitDebt = {
  accountId: 'card-a',
  name: 'Acme Card',
  paydownCents: 200_000,
  statementCents: 200_000,
  aprBps: 2499,
  // $2,000 at 24.99% over 12 months.
  interestCents: 4_165,
  minimumCents: 5_000,
  minimumDueCents: 5_000,
  dueDate: '2026-11-20',
}

/** A card at 29.99% whose minimum is due after the next payday. */
export const STORE_CARD: SplitDebt = {
  accountId: 'card-b',
  name: 'Store Card',
  paydownCents: 80_000,
  statementCents: 80_000,
  aprBps: 2999,
  // $800 at 29.99% over 12 months.
  interestCents: 1_999,
  minimumCents: 3_000,
  minimumDueCents: 0,
  dueDate: '2026-12-02',
}

/** An emergency fund already met, so it takes nothing. */
export const MET_FUND: SplitFacts['emergency'] = {
  goalId: null,
  starterShortCents: 0,
  shortCents: 0,
  homed: true,
}

const NO_MONEY: SentToday = { toCardsCents: 0, toCushionCents: 0 }

/** Nothing left to send today under any card plan. */
export const NOTHING_SENT = { split: NO_MONEY, statement: NO_MONEY, minimums: NO_MONEY }

/** The default money plan: split, highest rate first, a $1,000 cushion filled half and half. */
export const CHOICE: PlanChoice = {
  cardPlan: 'split',
  payoffOrder: 'rate',
  starterCushionCents: 100_000,
  cushionSharePercent: 50,
  debtFreeBy: null,
}

/** A $3,000 paycheck with $200 of bills, $2,000 of essentials and nothing else owed. */
export const BASE: SplitFacts = {
  ...CHOICE,
  paycheckCents: 300_000,
  carriedCents: 0,
  savedCents: 0,
  bills: [{ name: 'Phone', amountCents: 20_000, dueDate: '2026-11-18' }],
  debts: [],
  spending: {
    essentialsCents: 200_000,
    funCents: 0,
    funCategoryIds: [],
    fromBudgets: false,
    interestCents: 0,
  },
  setAsides: [],
  emergency: MET_FUND,
  goals: [],
  debtFreeReserveCents: 0,
  monthShape: { costs: [] },
  keepAhead: null,
}
