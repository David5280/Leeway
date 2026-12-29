// The actions behind the Horizon: today's best money move and what it leads
// to, what was out of the ordinary lately, what a debt would cost elsewhere,
// what a raise could do, investments beside the debt, and the best of them.

import { z } from 'zod'
import { readBestMoves } from '../domain/bestMoves.js'
import { moveDebt } from '../domain/horizon/moveDebt.js'
import { payOverTime } from '../domain/horizon/payOverTime.js'
import { readPaycheckYear } from '../domain/horizon/paycheckYear.js'
import { raiseWays } from '../domain/horizon/raise.js'
import { readHorizon } from '../domain/horizon/read.js'
import { sellToPay } from '../domain/horizon/sellToPay.js'
import { readOutsideRetirement } from '../domain/investments/outsideRetirement.js'
import { getFinancialProfile } from '../domain/profile/profile.js'
import { uncountedIn } from '../domain/retirement/stopping.js'
import { readUnusualSpending } from '../domain/unusualSpending.js'
import { defineAction } from './action.js'
import { settingsAndToday } from './today.js'

/** What get_horizon returns, one part per line. Joined into one description below. */
const HORIZON_PARTS = [
  "The owner's best money move today and what it leads to, worked out by rule with no AI: the next paychecks, the months until the cards and goals are done, and what the same money could add by retirement.",
  'now.moves is what to do today, best first: cover_overdraft, pay_bill (late), pay_debt or save, each with amountCents, mustCents (the part that cannot wait past payday), extraCents (the part from cash no plan covers, such as a refund, given a job here), dueDate, why (reason), keepsFree (it clears a statement that has cost no interest, so it stays that way) and yearlyCents (about what it saves or earns in a year). Lead with the first. now also holds keptCents (kept in checking until payday for bills, essentials, set-asides and new card charges), funLeftCents (theirs to spend, however they like), unplannedCents (cash still with no job) and shortCents (above 0, what cannot wait does not fit: say so first).',
  'finished holds the loans and plans that had their last payment in the past 45 days: each monthlyCents is theirs again, and the plan already counts it, so say so and where it goes now. Usually empty.',
  'nextDollar.uses ranks where a spare dollar earns or saves the most in a year (percent): match (what their employer adds, put in through their pay, not from checking), a statement still free of interest, a debt, investing (a range, never sure) or savings. close means the top two are a toss-up, so either is a fine choice.',
  'paychecks.stretches are today until payday and each paycheck after it, with what is due before the moves are made (a bill charged to a card on its own day), everydayCents (essentials, fun money and set-asides) and, in spareCents, what each leaves once the moves are made and any later one that falls short is covered (below 0 when nothing can cover it: say so); kept says what is kept for a short one (payday, cents) and which paycheck keeps it (from, null for the plan running now, heldCents in all); tightest is the place of the paycheck with the least to spare, and finishes are the statements still free of interest that a later payday can finish before dueDate, so what is left of them (leftCents) can wait at no cost. minimums are cards whose minimum the payment today only starts on: leftCents is still needed by dueDate, from the paycheck on payday, and covered says whether that paycheck can, so say so whenever you give what such a card gets now. A payment marked estimated is not billed yet.',
  "ahead looks month by month: facts (debts, minimumsOnly when the plan pays the cards only what they ask for, monthlyCents free each month, endings (bills with a last payment, each adding its payment from the month after inMonths), costs (yearly costs expected with nothing saved for them, each paid from the month it comes in, inMonths from today, so say them beside a date they move), goals), choice (toCardsCents and toGoalsCents today, and the owner's order, with cards as one entry, cushion the starter cushion and fund the rest of the emergency fund) and plan (doneIn, the month each is done, 0 for now and null for over 50 years; owedByMonth, savedByMonth and interestCents). The plan counts on the budgets; usual is the same months on what a usual month really leaves: payCents less billsCents, everydayCents (card interest left out, since the months ahead charge it themselves), onPlansCents (what 0% payment plans on the cards still take each month, list_payment_plans), sentAwayCents (moved from checking to accounts Leeway cannot see: sentAwayLast says when it last went out and, once it no longer counts, how Leeway knows it stopped: said by the owner or quiet for far longer than usual; while it counts, ask whether it still goes on: if not, set transfersStoppedOn with update_settings, and if so, suggest connecting that account), yearlyCents (a month's share of costs that come once a year, saved for or not; yearlySavedCents is the part of it already saved for, and the budgets leave out the rest), bigCents (single purchases of 20000 cents or more that are no bill, a month's share of the past year of them, since a few usual weeks may hold none; 0 while the history is too short; bigFunCents is the part of it that is fun money, so no vet, repair or license) and setAsideCents (what the budget holds for goals) gives monthlyCents; below 0 when more goes out than comes in, and then plan is null. swing says how rough that date is: the months until the cards are gone on $100 a month less spending (spendingLess) and on $100 more (spendingMore), null for never; whenever swing is not null, give both beside the date. When the two end in different months, say so once, without judgment.",
  'later is what the monthly free money could add by atAge in today\'s dollars once the list is done, if all of it were invested (addedBand), beside what current savings could come to (alreadyBand). Give both as ranges and say what they rest on, never as a promise. null without a birth year. couldStop answers "when could I stop working?": ages holds the first age whose savings, drawn at their withdrawal rate, and pensions started by then cover needMonthlyCents, in the middle case (mid), with slow markets (low, a later age) and strong ones (high); null when that is after 85. needMonthlyCents is what they live on now, their usual spending, and what they put by until then is what a usual month leaves (ahead.usual), so both rest on the same spending: a bill with a last payment (lastDueOn, like a car loan) leaves it once it ends, and its payment joins the savings, so ask when a loan ends if its bill has none. uncounted names what Leeway cannot see and would bring it closer (payroll, what their job takes from pay for retirement; pension_benefit, a pension with no benefit entered), so with either say the age is likely earlier and ask for it. Social Security is never counted.',
  'paychecks, ahead and later are null without a pay schedule, a usual paycheck or enough to plan from. It assumes pay, bills and budgets stay as they are and new card charges are paid each month; say it is an estimate. It names kinds of moves, never a stock or fund. Read only: the owner moves the money. Amounts are in cents.',
]

export const getHorizonAction = defineAction({
  name: 'get_horizon',
  title: 'Find the best money move',
  description: HORIZON_PARTS.join(' '),
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings, today } = await settingsAndToday(ctx)
    return readHorizon(ctx.db, settings, today, ctx.now())
  },
})

/** What get_unusual_spending returns, one part per line. */
const UNUSUAL_PARTS = [
  'What was out of the ordinary lately, and is left out of every typical month and projection.',
  'holidays compares holiday shopping (Nov 20 through Dec 25) with what the same number of usual days costs: spentCents, usualCents and extraCents, repeating charges, card interest and bank fees aside, with the categories where most of the extra went. through is the last day counted and over says whether the season has ended. null when they cost little more than usual, when there are too few usual days to compare with, and from three months after them. Once they are over, list_sinking_funds suggests the same extra as a yearly saving, with the share of each budget period it takes; add_sinking_fund starts it.',
  'oneOffs are purchases of the last 60 days far bigger than others in their category, latest first.',
  'Say it without judgment: the money is spent, and the point is making the next time easy. Read only. Amounts are in cents.',
]

export const getUnusualSpendingAction = defineAction({
  name: 'get_unusual_spending',
  title: 'See holiday and one-off spending',
  description: UNUSUAL_PARTS.join(' '),
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings, today } = await settingsAndToday(ctx)
    return readUnusualSpending(ctx.db, settings, today)
  },
})

const percent = z.number().min(0).max(100)
const toBps = (value: number) => Math.round(value * 100)

export const tryLowerRateAction = defineAction({
  name: 'try_lower_rate',
  title: 'Compare moving debt to a lower rate',
  description:
    'What the cards the plan pays down would cost moved to a lower rate, like a balance transfer or a loan, beside staying as they are, paying the same a month as the plan either way. Give the offer the owner has: aprPercent, months it lasts (leave out for a rate that stays, like a loan) and feePercent of what is moved. movedCents is what there is to move after what is paid today; stay and move each give months until it is gone (null over 50 years) and costCents (interest, plus feeCents for the move); savesCents is what moving keeps, below 0 when it costs more. Once the rate ends the dearest rate of today is assumed. result is null with nothing to move or no plan yet. Say it works only if they qualify and the old card stays at zero, and that a bank seldom takes a balance from its own cards. Never name a company or a card. Nothing is changed.',
  input: z.object({
    aprPercent: percent,
    months: z.number().int().min(1).max(120).optional(),
    feePercent: percent.default(0),
  }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { aprPercent, months, feePercent }) => {
    const { settings, today } = await settingsAndToday(ctx)
    const { ahead } = await readHorizon(ctx.db, settings, today, ctx.now())
    const offer = {
      aprBps: toBps(aprPercent),
      months: months ?? null,
      feeBps: toBps(feePercent),
    }
    return { result: ahead && moveDebt(ahead.facts, ahead.choice, offer) }
  },
})

export const tryPayOverTimeAction = defineAction({
  name: 'try_pay_over_time',
  title: 'See what paying over time could do',
  description:
    'What spreading a purchase over equal monthly payments at 0% would do, for "should I finance it?" or "is a payment plan worth it?". monthlyCents is each payment for months; debtGoneIn gives the months until the debt is gone without it and with it (0 when none is owed, null for never at this pace), and addedInterestCents what that debt charges on top because less goes to it. result is null with no plan yet. Read can_i_afford beside it for paying all of it now. It holds only at 0% with every payment on time: many store offers charge all the interest back when one is missed, so say so, and a plan with interest costs more than this. The choice is theirs, never scold. An estimate on their budgets. Nothing is changed.',
  input: z.object({
    amountCents: z.number().int().min(1).max(100_000_000),
    months: z.number().int().min(2).max(60).default(12),
  }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { amountCents, months }) => {
    const { settings, today } = await settingsAndToday(ctx)
    const { ahead } = await readHorizon(ctx.db, settings, today, ctx.now())
    return { result: ahead && payOverTime(ahead, amountCents, months) }
  },
})

export const tryRaiseAction = defineAction({
  name: 'try_raise',
  title: 'See what a raise could do',
  description:
    'What a raise could do, for how much of it is lived on: raiseCents is what it adds to a month of pay after tax, and livedCents the part spent (half when left out); the rest goes to the debts and goals first, then to savings. ways are none (no raise), all (all of it lived on), some (the part given) and keep (none of it lived on), each with debtsGoneIn (months until every debt is gone, 0 when none is owed, null for never at this pace) and, at atAge, the age they plan to stop at, paysCents (what savings and pensions could pay a month, the middle case) beside needCents (what life would cost a month by then), and workAge, the first age that covers it (null when not by 85). Living on all of it can come out behind no raise, since life costs more and nothing more is saved: say so plainly when it does, and never scold, as some of it is theirs to enjoy. uncounted names what Leeway cannot see and would raise paysCents (payroll, what their job takes from pay for retirement; pension_benefit, a pension with no benefit entered), so ask for it; Social Security, and what a raise adds to a pension, are never counted. ways is null without a plan, a birth year or known spending. An estimate at their usual pace, in dollars of today: say so. Nothing is changed.',
  input: z
    .object({
      raiseCents: z.number().int().min(1).max(10_000_000),
      livedCents: z.number().int().min(0).optional(),
    })
    .refine(({ raiseCents, livedCents = 0 }) => livedCents <= raiseCents, {
      message: 'livedCents cannot be more than the raise',
      path: ['livedCents'],
    }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { raiseCents, livedCents = Math.round(raiseCents / 2) }) => {
    const { settings, today } = await settingsAndToday(ctx)
    const { ahead } = await readHorizon(ctx.db, settings, today, ctx.now())
    const { retirement } = await getFinancialProfile(ctx.db, settings, today)
    const facts = ahead && { ahead, retirement: retirement.facts }
    return {
      ways: facts && raiseWays(facts, raiseCents, livedCents),
      uncounted: uncountedIn(retirement),
    }
  },
})

export const getInvestedBesideDebtAction = defineAction({
  name: 'get_invested_beside_debt',
  title: 'Compare investments with the debt',
  description:
    'Whether money invested outside retirement would do more paid to the debt. investedCents is what those accounts hold (retirement, health and college accounts are left out: taking money out of them early costs tax and often a penalty) and gainCents how far up or down it is on what was paid, null when the bank gives no cost; lossCountsBy, set only when it is down, is the last day a sale can lower the taxes for this year. paid is null with nothing invested, nothing owed or no end to the debt in sight; otherwise it compares paying paidCents of it to the debt today: savesCents of interest over months until the debt is gone on their budgets (monthsPaid with it paid), beside grows, what the same money might earn if left invested for those months (low, mid, high: a range, never a promise). asUsual is the same four at their usual spending, which leaves the debt longer and so saves more (null when not known, or when it never clears). Lead with the budgets, say the other beside it, never the saving of one beside what the other grows to, and call neither certain: both rest on how fast the debt goes. Tax on a sale is not in it: a gain sold may be taxed, and a loss may lower taxes unless the same thing is bought back within 30 days, so say so. Say what it shows and that keeping some for the fun of it is fine; the choice is theirs. Never name which holding to sell. An estimate. Read only. Amounts are in cents.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings, today } = await settingsAndToday(ctx)
    const outside = await readOutsideRetirement(ctx.db, today)
    const { returnPercent } = settings.retirement
    const { ahead } = await readHorizon(ctx.db, settings, today, ctx.now())
    return {
      ...{ ...outside, returnPercent },
      paid: ahead && sellToPay(ahead, outside.investedCents, returnPercent),
    }
  },
})

export const getPaycheckYearAction = defineAction({
  name: 'get_paycheck_year',
  title: 'See the next year of paychecks',
  description:
    'Every paycheck of the next year with what it has to pay and what it leaves, for timing anything big: which paychecks have room and which have none. Each of paychecks has payday, to (the day before the next), bills due from it (expected: true marks a yearly cost expected again, which no bill tracks and nothing is saved for yet: a guess, so offer add_sinking_fund for it; the holidays are spread over the paychecks of their season), billsCents and freeCents (what bills and everydayCents, the essentials, fun money, set-asides and card bills with no budget of each, leave of paycheckCents; below 0 when it falls short). freeCents beside them is the whole year. kept says which paycheck keeps how much (cents) for a later one that falls short (payday), as the paycheck plan does by itself. extraMonths are the months that bring one paycheck more than usual. Card payments are left out: free money is what pays the cards. An estimate from pay, bills and budgets as they are now, so say so. null without a pay schedule, a usual paycheck or enough to plan from. Read only. Amounts are in cents.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings, today } = await settingsAndToday(ctx)
    return { year: await readPaycheckYear(ctx.db, settings, today, ctx.now()) }
  },
})

export const getBestMovesAction = defineAction({
  name: 'get_best_moves',
  title: 'The best money moves outside the paycheck',
  description:
    'What else would leave the owner with more money, beyond what their paycheck plan does: read it for "what else can I do?", "how do I save more?" or any open question about getting ahead. The ones they can do today come first (takesAnOffer false), then by worthCents, what each is worth. sell_to_pay: selling paidCents of investments held outside retirement and paying the debt saves worthCents in interest over months if they keep to their budgets, beside grows, what it might earn if left invested as long; asUsual is the same at their usual spending, so say both and call neither certain (get_invested_beside_debt has the rest; gainCents is how far up or down it is, which matters for tax, and lossCountsBy the last day a sale at a loss can lower the taxes for this year). use_free_card: the charging cards carry a balance, so new purchases on them cost interest from the day they are made, at least worthCents a year on what usually goes there; the free cards (while each statement is paid in full) and checking cost nothing, points not counted (get_pay_with has the rest). stop_fee: a bank fee that still comes, and what it cost over the last year. ask_for_quote: insurance, internet or phone that costs worthCents a year more than about a year ago; a quote is free, but what it saves is not known, and the rise may have a reason of their own, like a different car or plan: when you know of one, say so and do not ask. drop_card_fee: what a card with a yearly fee cost over the last year after the credits it gave back, with nextOn, about when the next fee comes; points and perks never show, so ask what those are worth to them, and when it is not enough, suggest asking the bank before nextOn about changing to a card with no yearly fee, which most often keeps the account open (get_card_year_fees has the rest). lower_rate: what a common offer (a card at 0% for 15 months with a 3% fee) would save on the cards, only if they qualify; try_lower_rate works out another. file_early: filing taxes as soon as every W-2 is in, so a refund like the last one (refundCents, which came cameOn) could land about soonOn instead of usualOn and pay debt sooner, which saves worthCents in interest; monthsWith is how long the debt then lasts, beside months without one. No refund is certain, since pay, withholding and other income change from year to year, and no plan counts on it: say so, and that someone who turns out to owe can still file early and pay by the April deadline. mayBeTaxed is the largest sum that came in from outside that year (null with none that large): ask where it came from, since one out of a retirement account is taxed, which can shrink a refund or turn it into a bill. Each is worked out on its own, so never add them up. Lead with the first and say why in one line. The choice is theirs, and Leeway never moves money. Empty when there is nothing worth doing. Amounts are in cents.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings, today } = await settingsAndToday(ctx)
    return readBestMoves(ctx.db, settings, today, ctx.now())
  },
})

export const horizonActions = [
  getHorizonAction,
  getUnusualSpendingAction,
  tryLowerRateAction,
  tryPayOverTimeAction,
  tryRaiseAction,
  getInvestedBesideDebtAction,
  getPaycheckYearAction,
  getBestMovesAction,
]
