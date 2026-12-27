// Everyday spending lately, day by day and category by category: the stretch
// running now and the few before it, each against what it was held to. A
// stretch is a pay period while a paycheck plan is kept, and a budget period
// before one is. The running one is the spending limit itself
// (spendingLimit.ts), so its figures are the ones every other screen gives.

import type { Db } from '../db/pool.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import { bigThingsBetween } from './bigThings.js'
import { listEveryBill } from './bills.js'
import { budgetSummary, currentPeriod } from './budgetReport.js'
import { listCategories, type Category } from './categories.js'
import { currentEssentials } from './essentialSpending.js'
import { essentialIdsOf } from './essentials.js'
import { UNSORTED } from './limitParts.js'
import { readCurrentPay } from './pay/source.js'
import { recentPeriods } from './playbook/history.js'
import { readKeptSplit } from './playbook/keptPlans.js'
import { readPaySchedule } from './playbook/payPeriod.js'
import { spendingMoneyOf } from './playbook/planSpending.js'
import { planSpentByWindow } from './playbook/progressFacts.js'
import type { PaycheckSplit } from './playbook/split.js'
import { isEssential } from './playbook/splitSpending.js'
import { windowsThrough, type Window } from './playbook/window.js'
import { historyReader, type StoredTransaction } from './recurring.js'
import type { Settings } from './settings.js'
import {
  daysOf,
  lengthOf,
  usualADay,
  type SpendingCategory,
  type SpendingLately,
  type SpendingStretch,
} from './spendingDays.js'
import { readSpendingHistory } from './spendingHistory.js'
import { readSpending, type LimitBy, type SpentSoFar } from './spendingLimit.js'

/** How many stretches before the running one are read. */
const PAST_STRETCHES = 6

/** A finished stretch as it was planned: its days, and the plan or budgets it was held to. */
interface PastPlan {
  window: Window
  limitCents: number | null
  /** The bills the plan paid on lines of their own, which are never spending. */
  split: Pick<PaycheckSplit, 'lines'>
}

const NO_LINES: Pick<PaycheckSplit, 'lines'> = { lines: [] }

/** A stretch from its spending by the end of each day. */
function stretchOf(
  { start, end }: Window,
  soFar: SpentSoFar[],
  { limitCents, projectedCents }: Pick<SpendingStretch, 'limitCents' | 'projectedCents'>,
): SpendingStretch {
  return {
    start,
    end: addDays(end, -1),
    limitCents,
    spentCents: soFar.at(-1)?.spentCents ?? 0,
    projectedCents,
    days: daysOf(
      start,
      soFar.map((day) => day.byCategory),
    ),
  }
}

/** The pay periods before the running one, latest first, each with the plan kept for it. */
async function pastPaychecks(db: Db, settings: Settings, today: IsoDate): Promise<PastPlan[]> {
  const schedule = await readPaySchedule(db, settings, today)
  if (!schedule) return []
  const pay = await readCurrentPay(db, settings, today)
  const plans: PastPlan[] = []
  for (const window of recentPeriods(schedule, today).slice(1, 1 + PAST_STRETCHES)) {
    const split = await readKeptSplit(db, pay, window.start, null)
    plans.push({ window, limitCents: split && spendingMoneyOf(split), split: split ?? NO_LINES })
  }
  return plans
}

/** The budget periods before this one, latest first, held to today's budgets. */
async function pastPeriods(
  db: Db,
  settings: Settings,
  now: Date,
  budgeted: boolean,
): Promise<PastPlan[]> {
  const plans: PastPlan[] = []
  for (let offset = -1; offset >= -PAST_STRETCHES; offset--) {
    const { period: window } = currentPeriod(settings, now, offset)
    const limitCents = budgeted
      ? (await budgetSummary(db, settings, now, offset)).totals.budgetedCents
      : null
    plans.push({ window, limitCents, split: NO_LINES })
  }
  return plans
}

/** What was spent in a stretch by the end of each of its days through `last`. */
async function spentBy(
  db: Db,
  settings: Settings,
  { window, split }: Pick<PastPlan, 'window' | 'split'>,
  last: IsoDate,
): Promise<SpentSoFar[]> {
  // The bills as they stood then, so one paid in the stretch reads as paid.
  const bills = await listEveryBill(db, last)
  const windows = windowsThrough(window.start, last)
  return (await planSpentByWindow(db, settings, split, bills, windows)).spent
}

/** What a day usually costs in each category; null with too few usual days. */
type UsualADay = ReturnType<typeof usualADay>

/** What a usual day before the running stretch cost: in all, and without what counts as a big purchase. */
async function readUsual(
  db: Db,
  past: SpendingStretch[],
  end: IsoDate,
  oneOffs: StoredTransaction[],
  today: IsoDate,
): Promise<{ all: UsualADay; small: UsualADay }> {
  const without = (left: StoredTransaction[]) =>
    usualADay(
      past.flatMap((one) => one.days),
      end,
      left.map(({ date, categoryId, amountCents }) => ({ date, categoryId, cents: amountCents })),
    )
  const [first] = past
  if (!first) return { all: null, small: null }
  const left = new Set(oneOffs.map((one) => one.id))
  const big = await bigThingsBetween(db, first.start, addDays(end, -1), today)
  return {
    all: without(oneOffs),
    small: without([...oneOffs, ...big.filter((one) => !left.has(one.id))]),
  }
}

/** The categories spent in, each with what it is for and what the running stretch usually costs there. */
function categoriesOf(
  categories: Category[],
  settings: Settings,
  stretches: SpendingStretch[],
  usual: { all: UsualADay; small: UsualADay },
): SpendingCategory[] {
  const days = lengthOf(stretches.at(-1)!)
  const centsOf = (aDay: UsualADay, id: string | null) =>
    aDay && Math.round((aDay.get(id) ?? 0) * days)
  const usualOf = (id: string | null) => ({
    usualCents: centsOf(usual.all, id),
    usualSmallCents: centsOf(usual.small, id),
  })
  const spentIds = new Set(
    stretches.flatMap((one) => one.days.flatMap((day) => day.spent.map((part) => part.categoryId))),
  )
  const picked = currentEssentials(categories, settings.savingsPlan.essentialCategoryIds)
  const essentialIds = essentialIdsOf(categories, picked)
  const sorted = categories
    .filter(({ id }) => spentIds.has(id))
    .map((category): SpendingCategory => ({
      categoryId: category.id,
      name: category.name,
      job: isEssential(category, essentialIds) ? 'everyday' : 'fun',
      ...usualOf(category.id),
    }))
  if (!spentIds.has(null)) return sorted
  return [...sorted, { categoryId: null, name: UNSORTED, job: 'unsorted', ...usualOf(null) }]
}

/** The stretch running now, as the spending limit reads it, or a budget period held to nothing. */
async function readRunning(
  db: Db,
  settings: Settings,
  now: Date,
  readHistory: ReturnType<typeof historyReader>,
): Promise<{ by: LimitBy | null; stretch: SpendingStretch }> {
  const spending = await readSpending(db, settings, now, readHistory)
  if (spending) {
    return { by: spending.by, stretch: stretchOf(spending.window, spending.byDay, spending) }
  }
  const { period: window, today } = currentPeriod(settings, now)
  const soFar = await spentBy(db, settings, { window, split: NO_LINES }, today)
  return {
    by: null,
    stretch: stretchOf(window, soFar, { limitCents: null, projectedCents: null }),
  }
}

/** Everyday spending lately, as of now. */
export async function readSpendingLately(
  db: Db,
  settings: Settings,
  now: Date,
): Promise<SpendingLately> {
  const { today } = currentPeriod(settings, now)
  const readHistory = historyReader(db, today)
  // One at a time: db may be a transaction's client, which runs one query at once.
  const history = await readSpendingHistory(db, settings, today, readHistory)
  const { by, stretch: running } = await readRunning(db, settings, now, readHistory)
  const plans =
    by === 'plan'
      ? await pastPaychecks(db, settings, today)
      : await pastPeriods(db, settings, now, by === 'budget')
  const past: SpendingStretch[] = []
  for (const plan of plans) {
    // A stretch the bank history starts in the middle of would read as a cheap one.
    if (!history || plan.window.start < history.first) break
    const soFar = await spentBy(db, settings, plan, addDays(plan.window.end, -1))
    past.unshift(
      stretchOf(plan.window, soFar, { limitCents: plan.limitCents, projectedCents: null }),
    )
  }
  const usual = await readUsual(db, past, running.start, history?.oneOffs ?? [], today)
  const stretches = [...past, running]
  return {
    today,
    by,
    categories: categoriesOf(await listCategories(db), settings, stretches, usual),
    stretches,
  }
}
