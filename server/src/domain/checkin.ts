// A money check-in: one read of everything a coach needs, plus what needs attention.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { formatCents } from '../lib/money.js'
import { alertFormat } from './alertFormat.js'
import { listAccounts } from './accounts.js'
import { listAlerts } from './alerts.js'
import { listBills } from './bills.js'
import { budgetReport } from './budgetReport.js'
import { withRoom } from './budgetRoom.js'
import { getCashFlow } from './cashFlow.js'
import { attentionItems, type AttentionItem } from './coach.js'
import { listConnections } from './connections.js'
import { limitWarning } from './limitPace.js'
import { carriedOf } from './debts.js'
import { debtPlans } from './payoffPlans.js'
import { planDate } from './debtPayoff.js'
import { fundViewOf } from './emergencyGoal.js'
import { fundStanding } from './emergencyView.js'
import { essentialsOf } from './goalFunds.js'
import { goalReading } from './goalProgress.js'
import { paymentsTotal, statementInterest } from './liabilities/cardDue.js'
import { listGoals } from './goals.js'
import { listLeaks } from './leaks/leakSource.js'
import { readPaystubPayroll } from './paystubs/applied.js'
import { getNetWorth } from './netWorth.js'
import { typicalMonth } from './profile/income.js'
import { savingsMeasures, type SavingsMeasures } from './profile/profile.js'
import {
  pensionMonthlyTotals,
  type Pension,
  type PensionMonthlyTotals,
} from './retirement/pensions.js'
import { pensionsOf } from './retirement/pensionStore.js'
import { bankSeenRate, countedNote, countsPayroll, type SavingsRate } from './savings/rate.js'
import { readYourPlan } from './savings/moneyPlan.js'
import { planChoice } from './savings/planSettings.js'
import { getSavingsGlance, type SavingsGlance } from './savings/report.js'
import { historyReader } from './recurring.js'
import { chargesIn } from './recurringSeries.js'
import type { Settings } from './settings.js'
import { readSpendingLimit, type SpendingLimit } from './spendingLimit.js'
import { suggestionsOf, untrackedSeries } from './untrackedRecurring.js'

/** How far back the net worth change is measured. */
export const NET_WORTH_DAYS = 30

/** The spending limit without its days and categories, which get_spending_limit has. */
function limitGlance(limit: SpendingLimit) {
  const { by, start, end, limitCents, spentCents, leftCents, projectedCents } = limit
  return { by, start, end, limitCents, spentCents, leftCents, projectedCents }
}

export async function getCheckin(db: Db, settings: Settings, now: Date, today: IsoDate) {
  // One read of the history serves the suggestions, the leak alerts and the budget's projection.
  const history = historyReader(db, today)
  const series = untrackedSeries(db, today, history)
  const reading = goalReading(settings, today)
  const [
    report,
    cashFlow,
    bills,
    goals,
    plans,
    connections,
    recurring,
    worth,
    alerts,
    { accounts, savings, pensions },
    { monthly, pay },
    paystub,
    yourPlan,
    limit,
  ] = await Promise.all([
    budgetReport(db, settings, now, 0, history),
    getCashFlow(db, settings, today),
    listBills(db, today),
    listGoals(db, reading),
    debtPlans(db, 0, today, settings.savingsPlan.payoffOrder),
    listConnections(db),
    series.then(suggestionsOf),
    getNetWorth(db, today, NET_WORTH_DAYS),
    listAlerts(db, settings, today, [], { leaks: () => listLeaks(db, today, { series, history }) }),
    // Only what the savings glance needs beyond the reads above, not the whole profile.
    listAccounts(db, false).then(async (accounts) => ({
      accounts,
      savings: await getSavingsGlance(db, settings, today, accounts),
      pensions: await pensionsOf(db, accounts),
    })),
    typicalMonth(db, settings, today),
    readPaystubPayroll(db, today),
    readYourPlan(db, settings, today, now).then(planDate),
    readSpendingLimit(db, settings, now, history),
  ])
  const budget = withRoom(report, cashFlow, settings)
  // Read once with the goals, so the fund's goal, its card and this check-in agree.
  const { essentials } = await essentialsOf(db, reading)
  const fund = fundStanding(await fundViewOf(db, reading))
  const pensionPay = pensionMonthlyTotals(pensions, pay.cadence)
  const billsMonthlyCents = bills.reduce((sum, b) => sum + b.monthlyCents, 0)
  const money = (cents: number) => formatCents(cents, settings.currency, settings.locale)
  const attention: AttentionItem[] = attentionItems(
    {
      accountAlerts: alerts,
      budget,
      limitWarning: limitWarning(limit, alertFormat(settings)),
      cashFlow,
      bills,
      goals,
      debtGaps: plans.needsDetails,
      connections,
      untrackedCharges: chargesIn(recurring.map(({ series: found }) => found)),
    },
    money,
  )
  const { totals, period } = budget
  // The earliest point in the window is what net worth was when it began.
  const startWorth = worth.history[0]?.netWorthCents ?? worth.netWorthCents

  return {
    today,
    attention,
    /** Overdrawn accounts, cards over their limit, overdraft fees and low balances (see list_alerts). */
    alerts,
    /** The one limit on everyday spending and how it is going (see get_spending_limit). */
    limit: limit && limitGlance(limit),
    budget: {
      periodStart: period.start,
      periodEnd: period.end,
      daysLeft: period.daysLeft,
      daysToSpend: period.daysToSpend,
      budgetedCents: totals.budgetedCents,
      spentCents: totals.spentCents,
      setAsideCents: totals.setAsideCents,
      incomeCents: totals.incomeCents,
      previousSpentToDateCents: budget.previous.spentToDateCents,
    },
    /** Safe to spend until payday (see get_cash_flow): the one figure for what can be spent now. */
    cashFlow: {
      cashKnown: cashFlow.cashKnown,
      cashCents: cashFlow.cashCents,
      nextPayday: cashFlow.nextPayday,
      paydaySource: cashFlow.paydaySource,
      paydayEstimate: cashFlow.paydayEstimate,
      billsDueCents: cashFlow.billsDueCents,
      /** The card payments within billsDueCents, from their banks. */
      cardPayments: paymentsTotal(cashFlow.billsDue),
      overdraftCents: cashFlow.overdraftCents,
      /** What the money plan still holds for cards, savings and later bills this pay period, held out of safeCents. */
      planHeldCents: cashFlow.planHeldCents,
      planHeld: cashFlow.planHeld,
      /** What was put on cards since that payday and is still to pay, held out of safeCents too. */
      cardChargesCents: cashFlow.cardChargesCents,
      cardCharges: cashFlow.cardCharges,
      cardChargesSince: cashFlow.cardChargesSince,
      /** The bills still to be charged to a card before payday, held out of safeCents too. */
      cardBillsCents: cashFlow.cardBillsCents,
      cardBills: cashFlow.cardBills,
      /** How far all of it outruns the cash; 0 when it fits. */
      uncoveredCents: cashFlow.uncoveredCents,
      safeCents: cashFlow.safeCents,
      shortfallCents: cashFlow.shortfallCents,
      perDayCents: cashFlow.perDayCents,
    },
    /** The budget's room held to what is safe to spend, and the one line that says when they differ. */
    spendable: budget.spendable,
    /** How the owner's money plan shares out each paycheck (get_money_plan compares the plans). */
    moneyPlan: planChoice(settings.savingsPlan),
    /** Pay from the employers paying now: an estimate while any one's cadence is unconfirmed. */
    pay: {
      monthlyCents: monthly.incomeCents,
      estimate: monthly.incomeEstimated,
      cadence: pay.cadence,
      paycheckCents: pay.typicalPayCents,
      since: pay.since,
    },
    bills: { count: bills.length, monthlyCents: billsMonthlyCents },
    goals: goals.map((g) => ({
      name: g.name,
      kind: g.kind,
      percent: g.percent,
      remainingCents: g.remainingCents,
      targetDate: g.targetDate,
      perPeriodCents: g.perPeriodCents,
      monthlyNeededCents: g.monthlyNeededCents,
      projectedDate: g.projectedDate,
      onTrack: g.onTrack,
      heldBackCents: g.heldBackCents,
      status: g.status,
      balanceAsOf: g.balanceAsOf,
      /** True for a trip budget's goal, which is spent on the trip rather than bought. */
      forTrip: g.trip !== null,
    })),
    debts:
      plans.debts.length === 0
        ? null
        : {
            owedCents: plans.debts.reduce((sum, d) => sum + d.balanceCents, 0),
            minimumsCents: plans.minimumsCents,
            /** What is charged interest and the highest rate on it; null with nothing carried. */
            carried: carriedOf(plans.debts),
            // The owner's own plan, the date every screen gives; null cardPlan is minimums only.
            cardPlan: yourPlan?.cardPlan ?? null,
            debtFreeDate: (yourPlan ?? plans.minimumsOnly).debtFreeDate,
            totalInterestCents: (yourPlan ?? plans.minimumsOnly).totalInterestCents,
            /** Interest the banks charged on the latest statements; null when none says. */
            interestChargedCents: statementInterest(accounts),
          },
    netWorth: {
      netWorthCents: worth.netWorthCents,
      changeCents: worth.netWorthCents - startWorth,
      sinceDays: NET_WORTH_DAYS,
    },
    savings: savingsGlance(
      savings,
      { pensions, pensionPay },
      savingsMeasures({
        fund,
        contributions: savings.contributions,
        pensionMonthlyCents: pensionPay.memberCents,
        planMonthlyCents: paystub.planMonthlyCents,
        stalePlan: paystub.stalePlan,
        matchMonthlyCents: paystub.matchMonthlyCents,
        monthly,
        essentials,
        settings,
        today,
      }),
    ),
  }
}

/** The savings rate as the check-in reports it, beside what it counts. */
function rateGlance(savingsRate: SavingsRate | null) {
  return {
    /**
     * The savings rate as far as the bank sees it: payroll deductions are never
     * in it, so the key says so wherever it is read. Null when pay or saving is
     * unknown, never a guess of zero.
     */
    bankSeenSavingsRatePercent: bankSeenRate(savingsRate)?.percent ?? null,
    /**
     * The rate with the payroll deductions Leeway knows (a pension the owner
     * entered, a 401(k), 457 or 403(b) and any employer match a recent paystub shows);
     * null when none are known.
     */
    payrollIncludedSavingsRatePercent:
      savingsRate && countsPayroll(savingsRate) ? savingsRate.percent : null,
    /** What the rate counts, in the words the owner sees beside it; null without a rate. */
    savingsRateNote: savingsRate ? countedNote(savingsRate) : null,
  }
}

/** The pensions the check-in reports on, and what they take from pay. */
interface PensionGlanceInput {
  pensions: Pension[]
  pensionPay: PensionMonthlyTotals
}

/**
 * Whether a pension is recorded, and what it takes from pay a month and the
 * employer adds, where the owner entered enough to say. A recorded pension is
 * retirement saving, whatever goes into a 401(k) or IRA. Null with none.
 */
function pensionGlance({ pensions, pensionPay }: PensionGlanceInput) {
  if (pensions.length === 0) return null
  return {
    count: pensions.length,
    monthlyContributionCents: pensionPay.memberCents,
    employerMonthlyCents: pensionPay.employerCents,
  }
}

/**
 * Savings at a glance: the total and how it moved this month, the emergency
 * fund, the savings rate and any pension, worked out as the financial profile
 * does. Null with neither savings nor a pension.
 */
function savingsGlance(
  savings: SavingsGlance,
  pension: PensionGlanceInput,
  { emergencyFund, savingsRate }: SavingsMeasures,
) {
  if (!savings.hasSavings && pension.pensions.length === 0) return null
  return {
    /** Whether any savings, retirement or investment account is counted; false with only a pension. */
    hasSavingsAccounts: savings.hasSavings,
    totalCents: savings.totalCents,
    /** Measured from the first of the month, or from the first day of history when later. */
    changeThisMonthCents: savings.month?.changeCents ?? null,
    changeSince: savings.month?.since ?? null,
    emergencyFundMonths: emergencyFund?.monthsCovered ?? null,
    emergencyFundTargetMonths: emergencyFund?.targetMonths ?? null,
    ...rateGlance(savingsRate),
    pension: pensionGlance(pension),
  }
}

export type Checkin = Awaited<ReturnType<typeof getCheckin>>
