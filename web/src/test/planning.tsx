// Fixtures for the planning screens (Plan, Bills and Wealth's pages),
// built with the server's own math where there is some.

import { belowZero, type SavingsSource } from '../../../server/src/domain/belowZero'
import { cashPath, lowestPoint } from '../../../server/src/domain/cashPath'
import { billInputSchema, scheduleOf } from '../../../server/src/domain/bills'
import type { GoalProgressFacts } from '../../../server/src/domain/goalPlan'
import { goalOf } from '../../../server/src/domain/goalProgress'
import { goalInputSchema } from '../../../server/src/domain/goals'
import { planPayoff, type Debt } from '../../../server/src/domain/payoff'
import { retirementView } from '../../../server/src/domain/profile/views'
import type { RetirementPatch } from '../../../server/src/domain/retirement/assumptions'
import type { RetirementInput } from '../../../server/src/domain/retirement/plan'
import { formatWholeCents } from '../../../server/src/lib/money'
import { Route, Routes } from 'react-router-dom'
import type {
  Account,
  Bill,
  CashFlow,
  DebtPlans,
  Goal,
  RecurringSeries,
  Settings,
} from '../api/client'
import type { RetirementView } from '../pages/plan/retirement/fields'
import { BillsPage } from '../pages/Bills'
import { Plan } from '../pages/Plan'
import { RetirementPage } from '../pages/Retirement'
import { Wealth } from '../pages/Wealth'
import { CardPayoffPage } from '../pages/CardPayoff'
import { paths, SCREEN_ROUTES } from '../routes'
import { checkIdleCash } from '../lib/idleCash'
import {
  account as baseAccount,
  budgetFor,
  fakeServer,
  renderSignedIn,
  type Handlers,
} from './fake'
import { fundsView } from './funds'
import { noPay } from './pay'
import { NO_PAYSTUB_IN_USE } from './paystub'
import { playbookOf } from './playbook'
import { retirementProfile } from './profile'

export const TODAY = '2026-11-17'

/** A bill as list_bills returns it on November 17th. */
export function bill(
  fields: Partial<Bill> & { name: string; amountCents: number; anchorDate: string },
): Bill {
  const { id, lastPaidDate, lastPaidCents, reads, accountId, trackedOn, markedPaidOn, ...rest } =
    fields
  const { learnedAverageCents, ...input } = rest
  return scheduleOf(
    {
      // Test category ids are not UUIDs, so the category is checked apart from the schema.
      ...billInputSchema.parse({ cadence: 'month', ...input, categoryId: null }),
      categoryId: input.categoryId ?? null,
      id: id ?? `bill-${fields.name.toLowerCase()}`,
      reads: reads ?? 'bank_text',
      accountId: accountId ?? null,
      // Tracked today unless told otherwise, so earlier due dates count as paid.
      trackedOn: trackedOn ?? TODAY,
      markedPaidOn: markedPaidOn ?? null,
      learnedAverageCents: learnedAverageCents ?? null,
      lastPaidDate: lastPaidDate ?? null,
      lastPaidCents: lastPaidCents ?? null,
    },
    TODAY,
  )
}

export function series(fields: Partial<RecurringSeries> & { name: string }): RecurringSeries {
  return {
    key: fields.name.toLowerCase(),
    direction: 'out',
    cadence: 'month',
    typicalAmountCents: 1549,
    amountVaries: false,
    count: 4,
    lastDate: '2026-10-20',
    nextDate: '2026-11-20',
    categoryId: null,
    accountId: null,
    suggestedKind: 'subscription',
    ...fields,
  }
}

/** No contributions lately: the history of a goal nobody has put money toward. */
export const NO_PROGRESS: GoalProgressFacts = {
  savedThisPeriodCents: 0,
  recentSavedCents: 0,
  recentDays: 90,
}

/**
 * A goal as list_goals returns it on November 17th, budgeting by the month,
 * from the server's own math. `facts` stands in for its recent history.
 */
export function goal(
  fields: { name: string; targetCents: number } & Partial<Goal>,
  facts: GoalProgressFacts = NO_PROGRESS,
): Goal {
  const {
    id,
    accountName,
    accountBalanceCents,
    balanceAsOf,
    createdOn,
    emergencyMonths,
    followedAccountIds,
    trip,
    ...input
  } = fields
  return goalOf(
    {
      // Test account ids are not UUIDs, so the account is checked apart from the schema.
      ...goalInputSchema.parse({ ...input, accountId: null }),
      accountId: input.accountId ?? null,
      id: id ?? `goal-${fields.name.toLowerCase().replaceAll(' ', '-')}`,
      accountName: accountName ?? null,
      accountBalanceCents: accountBalanceCents ?? null,
      balanceAsOf: balanceAsOf ?? null,
      createdOn: createdOn ?? '2026-09-01',
      emergencyMonths: emergencyMonths ?? null,
      followedAccountIds: followedAccountIds ?? null,
      trip: trip ?? null,
    },
    facts,
    { today: TODAY, period: { kind: 'monthly', startDay: 1 } },
  )
}

/** An account as the Plan screen tests expect: $2,500.00 unless told otherwise. */
export function account(fields: Partial<Account> & Pick<Account, 'id' | 'name'>): Account {
  return baseAccount({ balanceCents: 250000, ...fields })
}

/** A bill still to go on a card before payday. */
export const STREAMING: CashFlow['cardBills'][number] = {
  billId: 'bill-streaming',
  name: 'Streaming',
  dueDate: '2026-11-18',
  amountCents: 1600,
  overdue: false,
  cardId: 'acct-card',
  cardName: 'Acme Card',
}

/**
 * get_cash_flow's answer, with its below zero warning and its path to payday
 * worked out by the server's own math from these figures and savings, unless
 * a test sets them.
 */
export function cashFlow(fields: Partial<CashFlow> = {}, savings: SavingsSource[] = []): CashFlow {
  const flow: Omit<CashFlow, 'belowZero' | 'path' | 'lowest'> = {
    today: TODAY,
    nextPayday: '2026-11-27',
    paydaySource: 'pay_period',
    paydayEstimate: false,
    expectedPayCents: null,
    daysUntilPayday: 10,
    daysToSpend: 10,
    cashKnown: true,
    cashCents: 150000,
    billsDue: [
      {
        billId: 'bill-phone',
        name: 'Phone',
        dueDate: '2026-11-20',
        amountCents: 6000,
        overdue: false,
      },
    ],
    billsDueCents: 6000,
    overdraftCents: 0,
    planHeld: [],
    planHeldCents: 0,
    cardCharges: [],
    cardChargesCents: 0,
    cardChargesSince: '2026-11-06',
    cardBills: [],
    cardBillsCents: 0,
    uncoveredCents: 0,
    safeCents: 144000,
    planSpendingLeftCents: null,
    shortfallCents: 0,
    perDayCents: 14400,
    // The Plan screen reads the cash alone; the budget's lead is the Overview's.
    spendable: null,
    ...fields,
  }
  const path = fields.path ?? cashPath(flow)
  return {
    ...flow,
    belowZero: 'belowZero' in fields ? fields.belowZero! : belowZero(flow, savings),
    path,
    lowest: fields.lowest ?? lowestPoint(path),
  }
}

/** Plans for these debts from the server's payoff math, debt-free dates counted from December. */
export function debtPlans(
  debts: Debt[],
  extraCents = 0,
  needsDetails: DebtPlans['needsDetails'] = [],
): DebtPlans {
  const withDate = (plan: ReturnType<typeof planPayoff>) => ({
    ...plan,
    debtFreeDate:
      plan.months === null
        ? null
        : new Date(Date.UTC(2026, 10 + plan.months, 1)).toISOString().slice(0, 10),
  })
  const minimums = debts.reduce((sum, d) => sum + (d.minimumCents ?? 0), 0)
  return {
    debts: debts.map((d) => ({
      ...d,
      type: 'credit',
      minimumEstimated: d.minimumCents === null,
      carriedCents: d.balanceCents,
    })),
    needsDetails,
    minimumsCents: minimums,
    avalanche: withDate(planPayoff(debts, extraCents, 'avalanche')),
    snowball: withDate(planPayoff(debts, extraCents, 'snowball')),
    minimumsOnly: withDate(planPayoff(debts, 0, 'minimums')),
    chosen: 'avalanche',
    extraCents,
    // No money plan unless a test gives one: the minimums' date stands.
    yourPlan: null,
    leftOut: [],
  }
}

/**
 * The server for the planning screens (Plan, Wealth and the pages
 * under them): cash flow and an everyday payday playbook are always there,
 * with no emergency fund to offer, no goal order, nothing entered by hand, no
 * calendar, no trips and no accounts' extras unless a test says otherwise;
 * the rest per test.
 */
/** Idle cash inputs before any checking balance is known. */
const NO_CHECKING = {
  checkingCents: 0,
  cashKnown: false,
  billsCents: 0,
  cardsOwedCents: 0,
  dailySpendCents: 0,
  daysToSpend: 0,
  nextPayday: TODAY,
  paydayKnown: false,
  overdrawn: false,
  tight: false,
}

export function planServer(handlers: Handlers, routes: Record<string, () => Response> = {}) {
  return fakeServer(
    {
      get_cash_flow: () => cashFlow(),
      // No budgets yet.
      get_budget: () => budgetFor([], []),
      // Checking's balance not known, so nothing is spare to suggest.
      get_idle_cash: () => checkIdleCash(NO_CHECKING),
      get_pay: () => noPay,
      // Before pay and spending are known, so the card plans are not worked out yet.
      get_money_plan: () => null,
      // No accounts, so Paying off your debts offers to connect a bank.
      list_accounts: () => [],
      get_emergency_fund: () => null,
      // Nothing owed, so no plan clears the cards on a date.
      plan_debt_payoff: () => debtPlans([]),
      get_goal_order: () => ({ monthlyCents: 0, source: 'none', goals: [] }),
      list_owned_and_owed: () => ({ owned: [], owed: [], ownedCents: 0, owedCents: 0 }),
      list_trips: () => [],
      // No bills, categories or repeating charges yet, for Bills and ahead.
      list_bills: () => ({
        bills: [],
        monthlyCents: 0,
        subscriptionsMonthlyCents: 0,
        ended: [],
        cardPayments: [],
      }),
      list_categories: () => [],
      find_recurring: () => [],
      list_sinking_funds: () => fundsView(),
      get_payday_playbook: () => playbookOf(),
      calendar_status: () => ({ connected: false }),
      get_forecast: () => ({ connected: false, today: TODAY, weeks: [], onCards: [], note: null }),
      get_paystub_use: () => NO_PAYSTUB_IN_USE,
      list_recent_balances: () => [],
      list_alerts: () => [],
      // No card history yet, so nothing to say on which way the cards go.
      get_card_direction: () => null,
      // Nothing kept yet, so no date to compare with.
      get_forecast_history: () => [],
      // Every way to pay is free, so nothing to choose between.
      get_bill_days: () => [],
      get_card_year_fees: () => [],
      get_invested_beside_debt: () => ({
        ...{ investedCents: 0, gainCents: null, lossCountsBy: null, returnPercent: 6, paid: null },
      }),
      list_payment_plans: () => ({ plans: [], asking: null, purchases: [] }),
      get_shop_around: () => [],
      get_best_moves: () => [],
      get_worth_moves: () => null,
      get_pay_with: () => ({ charging: [], free: [], checking: true, yearlyCents: 0 }),
      get_card_interest: () => ({
        cards: [],
        monthlyInterestCents: 0,
        missingApr: 0,
        paid: { months: [], totalCents: 0 },
      }),
      ...handlers,
    },
    routes,
  )
}

/**
 * The planning screens at an address, with their routes as the app has them,
 * and the settings given: Your plan with Paying off your debts, Bills and
 * ahead, and Net worth with Retirement.
 */
export function renderPlanning(path: string = paths.plan(), settings?: Settings) {
  return renderSignedIn(
    <Routes>
      <Route path={SCREEN_ROUTES.plan} element={<Plan />} />
      <Route path={SCREEN_ROUTES.bills} element={<BillsPage />} />
      <Route path={SCREEN_ROUTES.cardPayoff} element={<CardPayoffPage />} />
      <Route path={SCREEN_ROUTES.wealth} element={<Wealth />} />
      <Route path={SCREEN_ROUTES.retirement} element={<RetirementPage />} />
    </Routes>,
    { route: path, settings },
  )
}

/** A retirement view as project_retirement returns it, from the server's own math and words. */
export function retirementOf(
  fields: Partial<RetirementInput> = {},
  assumptions: RetirementPatch = {},
): RetirementView {
  const profile = retirementProfile(fields, assumptions)
  const money = (cents: number) => formatWholeCents(cents, 'USD', 'en-US')
  return {
    asOf: TODAY,
    whatIf: false,
    ...retirementView(profile, { money, locale: 'en-US' }),
  }
}
