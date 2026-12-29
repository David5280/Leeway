// The payday playbook: closing out the pay period that just ended and
// planning the new paycheck. Read only, so an assistant can explain it; it
// never moves money.

import { z } from 'zod'
import { readPaycheckHistory } from '../domain/playbook/history.js'
import { readPlaybook } from '../domain/playbook/read.js'
import { readMoneyPlan } from '../domain/savings/moneyPlan.js'
import type { Settings } from '../domain/settings.js'
import type { IsoDate } from '../lib/dates.js'
import { isoDateSchema } from '../lib/schemas.js'
import { defineAction } from './action.js'
import { settingsAndToday } from './today.js'

const DESCRIPTION = [
  'The payday playbook: what was left of the last pay period, what to do with it, and a plan for the new paycheck.',
  'lastPayday is the latest payday on or before today (null while no pay schedule is known) and justPaid is true for a few days after it; nextPayday, paydaySource and paydayEstimate are the same payday get_cash_flow gives.',
  'closeOut is the pay period that just closed (start to end, both included; null with no pay schedule): budgetedCents is what there was to spend, spentCents what was spent of it (transfers between own accounts never count), and leftoverCents the difference, negative when spending went past it, with each category. by says what it is measured against: plan, the essentials and fun money of the paycheck plan kept for that period, as get_spending_limit measured it (its categories have no budgetCents or leftCents of their own), or budget, before one was kept, one pay period of the flexible budgets (expense categories with a budget that track pace; fixed bills and categories that roll over are left out).',
  'suggestions share out a positive leftover in the order the money plan pays: emergency_fund (what the fund is short of its target), goal (the open goals due soonest, each with its targetDate or null) and debt (the highest interest debt), except that a debt at 6% or more comes before the emergency fund unless cardPlan is minimums (with split, the starter safety fund still comes first and the rest of the fund follows the debt, so emergency_fund can be listed twice); then retirement (what a pay period needs to reach the savings rate target; a nudge toward it, never call the owner short or behind, as the rate may miss a 401(k) taken from pay) and idle_cash (checking holding more than it needs until payday); empty when nothing was left, and whenever there is a split, which plans what was left with the paycheck.',
  "plan is the new paycheck: paycheckCents (the usual paycheck, null when unknown), periodStart (the latest payday) and nextPayday, lines of every bill due in that pay period, paid or not (each with dueDate, paid and overdue), and any from the pay period before still owed or paid since payday, and set-asides (goals, trip budgets and sinking funds, each one paycheck's share of what the budget's room holds back), billsCents, setAsideCents, everydayCents (the paycheck less both, left for everyday spending; it stays the same all pay period, and is not the Spending budget) and safeToSpendCents (what can be spent now: get_cash_flow's spendable.leadCents, the split's essentials and fun money left, or the budget's room before a split is kept, held to cash safe to spend; quote it as is and never subtract anything from it again). For bills still to come before payday and whether checking dips below zero, use get_cash_flow.",
  "split gives every dollar of the paycheck, plus carriedCents, a job: carriedCents is the cash already in checking when the period began beyond the paycheck (below zero when overdrawn), so the lines add up to paycheckCents plus carriedCents (null without a pay schedule, a usual paycheck, or budgets or enough spending history): lines of kind bill (due before payday, one charged to a card too), next_bills (kept in checking for the paycheck on forPayday, which has more due than it covers: nothing to send, never spending money), debt (one per card or loan owed, highest rate first, even at 0 when nothing is needed: minimumCents is the minimum due before payday within amountCents, dueDate the next minimum's due date, and any extra pays down debt carried from the last statement, on top of new charges, with interestSavedCents about how much interest a month that extra saves and interestCents about how much interest a month the debt carried costs before this paycheck, worth telling the owner; a loan's own payment is a bill or spending), essentials (what the essential budgets plan for until payday beyond the bills, or usual spending beyond bills without budgets), fun (fun money: what the other budgets plan for until payday), set_aside (the budget's share for a goal or sinking fund), emergency_fund (a $1,000 starter safety fund first, then the rest of the target), goal and savings, each with a one-line reason. cardPlan is how cards beyond their minimums are paid, set with update_settings savingsPlan.cardPlan: split, shown to the owner as Split with savings (the default: while the starter safety fund, savingsPlan.starterCushionCents, is short, what is left after the musts, fun money and set-asides goes cushionSharePercent to it and the rest to cards; then all of it to cards), statement, shown as Pay statements in full (each statement balance that can be paid in full first, in payoffOrder, then what is left toward the others, then as split) or minimums, shown as Minimum payments; payoffOrder says which card extra goes to first: rate (highest rate, the default) or balance (smallest balance). Under split and statement, a statement that costs no interest yet is paid whole first when there is enough, as it would start charging once left unpaid; with too little to clear it, it takes its turn by the payoff order. get_money_plan compares the three plans. shortCents is how far bills, minimums and essentials outrun the paycheck and carriedCents, and then nothing else is given. Debts below 6% get only their minimums. The split is kept as it stood when the pay period began (periodStart to nextPayday), and planned again when cardPlan, payoffOrder, starterCushionCents, cushionSharePercent or debtFreeBy changes, or when a card's new statement comes in before any card money has moved, each time with what was already sent to cards and savings on the lines it went to (fun money is less, with a reason saying so, when the debt free date needs it); each line has doneCents, what the banks show went toward it since payday (a bill paid; payments and refunds into that card or loan, new charges left out, since those are spending already; transfers into savings and investment accounts less transfers out, shared over the saving lines in order; for fun the spending in funCategoryIds so far, and for essentials the rest of the spending, bills left out), and done, true once doneCents reaches amountCents and never for essentials, fun or next_bills. Only say a step is done when done is true.",
  "cards says why each card gets its amount, in the order the money reaches them, cards given nothing included: amountCents, reason, aprBps, dueDate of its next minimum, owedCents (left on its last statement when this was planned, or in all when onStatement is false; for a card with nothing due then, what it owes now, as its statement came since), leftCents of it still owed after, and interestSavedCents a month. Answer 'why this much to this card?' from it.",
  'jobs is the split, or the plan without one, gathered into bills, debt (cards and loans), saving and spending, each with cents, a job given nothing left out: the plan as the payday notification tells it.',
  "toSavings is how much to move into savings this paycheck: cents and doneCents are the saving job's (0 when there is none), and when cents is 0, heldBy says why: short (the musts need more than the money), cards (the owner's card plan sends what is left to cards first, starting with firstCard, its name and about how much interest a month it costs) or spending (bills and spending money take it all); heldBy is null when something goes to savings or there is no split. Savings starts once the cards are paid off, on the date plan_debt_payoff's yourPlan gives. Where it goes is the emergency fund's counted accounts (get_emergency_fund): with none, the owner should link a savings account; never count a checking account as savings unless the owner picked it for the fund.",
  "ahead is the next paycheck's jobs, worked out early in the last two days before it lands: payday, paycheckCents, carriedCents (the cash checking holds now, planned with it, so jobs add up to both), nextPayday (the payday after it), debts (what it pays each card and loan, by accountId) and jobs as above, so anything still unpaid is in the jobs (null on other days, or while the payday or the paycheck is only an estimate).",
  'Everything here is a suggestion: say so, and never claim money was moved. Amounts are in cents.',
].join(' ')

export const getPaydayPlaybookAction = defineAction({
  name: 'get_payday_playbook',
  title: 'Get the payday playbook',
  description: DESCRIPTION,
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings, today } = await settingsAndToday(ctx)
    return readPlaybook(ctx.db, settings, today, ctx.now())
  },
})

const HISTORY_DESCRIPTION = [
  'Payday history: where each paycheck went, one pay period at a time (a payday up to the next; the one still running counts up to today).',
  'periods lists up to 13 pay periods, newest first (empty while no pay schedule is known), each with start, end (the next payday, not included), current, incomeCents (money filed as income, paychecks included) and spentCents (spending as a month counts it: purchases, never card payments).',
  'period is the one starting on periodStart, or the newest when none is given (null when it is not in periods): categories (spending by category, the most first, with money out not yet filed as its own row), savedCents (moved into savings and investment accounts less moved out), paidDownCents (how far cards and loans came down: payments less new charges) and split (the paycheck split kept when that period began, as get_payday_playbook describes it, with how far each step got by the end of the period; null for periods before splits were kept).',
  'Read only: never claim money was moved. Amounts are in cents.',
].join(' ')

export const getPaycheckHistoryAction = defineAction({
  name: 'get_paycheck_history',
  title: 'Get payday history',
  description: HISTORY_DESCRIPTION,
  input: z.object({
    periodStart: isoDateSchema
      .optional()
      .describe('The payday a pay period starts on, from periods; the newest when left out.'),
  }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, input) => {
    const { settings, today } = await settingsAndToday(ctx)
    return readPaycheckHistory(ctx.db, settings, today, input.periodStart ?? null)
  },
})

const MONEY_PLAN_DESCRIPTION = [
  "The owner's money plan compared: how each card plan would treat this paycheck and the months ahead. null without a pay schedule, a usual paycheck, or budgets or enough spending history.",
  "choice is what the owner has chosen now (cardPlan, payoffOrder rate or balance, starterCushionCents, cushionSharePercent, debtFreeBy), all set with update_settings savingsPlan. debtFreeBy is the month the owner wants every card paid off by (null for none): each paycheck then holds what the cards need for it before fun money, except on minimums. debtFreeGoal (null without a date) says whether the owner's plan is onTrack for it and fromFunCents, how much less fun money this paycheck gets for it. Pass debtFreeBy to preview another date without saving it. paycheckCents and carriedCents (cash already in checking when it landed) are what the plan has to work with.",
  "options holds minimums, statement and split, each with toCardsCents, toCushionCents, toBillsCents and toSpendingCents, its essentials and fun money (this paycheck's split, what is already sent included), statementsLeftCents (what is left of the cards' latest statements once this paycheck has sent all it still can: above 0 on statement, paying in full is not doable from this paycheck), safeCents (get_cash_flow's safe to spend under that plan) and leadCents (what the dashboard would lead with), and outlook: months and debtFreeDate until every card worth paying down early (6% or more) is paid off (null when never within 50 years), totalInterestCents, interestSavedCents against minimums only, firstMonthCents, debts, each with months, paidOffDate and interestCents, and owedByMonth, what is owed in all at the start and after each month over the months the three plans' chart shares (two to ten years).",
  'The outlook assumes pay, bills and budgets stay as they are, new card charges are paid off each month, and minimums follow the usual card formula; say it is an estimate. Read only: changing the plan is update_settings, and nothing here moves money. Amounts are in cents.',
].join(' ')

/** The settings with a debt free date to preview in place of the one set; as they are without one. */
export const previewing = (settings: Settings, debtFreeBy: IsoDate | null | undefined): Settings =>
  debtFreeBy === undefined
    ? settings
    : { ...settings, savingsPlan: { ...settings.savingsPlan, debtFreeBy } }

export const getMoneyPlanAction = defineAction({
  name: 'get_money_plan',
  title: 'Compare the money plans',
  description: MONEY_PLAN_DESCRIPTION,
  input: z.object({
    debtFreeBy: isoDateSchema
      .nullable()
      .optional()
      .describe(
        'A debt free date to preview the plans with, in place of the one set (null for none); nothing is saved.',
      ),
  }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, input) => {
    const { settings, today } = await settingsAndToday(ctx)
    return readMoneyPlan(ctx.db, previewing(settings, input.debtFreeBy), today, ctx.now())
  },
})
