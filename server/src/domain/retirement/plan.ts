/**
 * Retirement: the one place Leeway works out what pensions and savings could
 * pay in retirement. The financial profile holds the result, and the
 * retirement lens, the digest and the weekly email read it there. Pure.
 *
 * How the parts fit:
 * - Assumptions come from settings (assumptions.ts), and the owner can change
 *   every one. Without a birth year there is no projection, only a request
 *   for one.
 * - Savings to draw on are the retirement and investment accounts, plus cash
 *   savings beyond the emergency fund's target: the emergency fund stays for
 *   emergencies. They grow in today's dollars as a low, middle and high case
 *   (projection.ts), with a monthly contribution: the owner's figure, else
 *   transfers Leeway found going to investment and retirement accounts, else
 *   nothing.
 * - Each pension pays its benefit from the age it starts (pensions.ts). A
 *   pension's member balance is not savings to draw on: it is what pays the
 *   benefit, so counting both would count it twice.
 * - Income is the pensions' benefits plus savings drawn at the withdrawal rate,
 *   against a target: the owner's figure, else recent monthly spending.
 * - Whether that is on track is said only when every pension's benefit is
 *   known and has started by the age projected: a pension with no benefit
 *   entered, or one that starts later, could cover the whole target.
 * - A pension is retirement saving, so an owner with one is never told they
 *   fall short: the projection then says only when the target is met, and
 *   otherwise gives the figures without a verdict.
 * - Saving taken from pay (a pension, a 401(k)) never reaches the bank. So
 *   until a pension, a recent paystub or the owner's own monthly figure says
 *   what pay puts in, there is no verdict either: savings alone would read
 *   as a shortfall that payroll saving may well cover.
 * - An owner already past the planned retirement age is projected for the
 *   age they are now, never for an age behind them.
 */

import type { IsoDate } from '../../lib/dates.js'
import type { Cadence } from '../../lib/periods.js'
import type { RetirementAssumptions } from './assumptions.js'
import { spendingIn, type Ending } from './endings.js'
import {
  pensionBenefit,
  pensionPayIn,
  type Pension,
  type PensionBenefit,
  type PensionPayIn,
} from './pensions.js'
import {
  caseReturns,
  addBands,
  growthBand,
  ZERO_BAND,
  mapBand,
  realReturnPercent,
  type Band,
  type BandPoint,
} from './projection.js'

/** Within this share of the target, the middle case counts as on track. */
const ON_TRACK_PERCENT = 95
/** Below this share, the middle case is below target rather than close. */
const CLOSE_PERCENT = 75
/** How many years later Leeway looks for a retirement age that meets the target. */
const LATER_YEARS = 5

export type OnTrack = 'on_track' | 'close' | 'below_target'

/** Said with every projection, wherever it is shown. */
export const PROJECTION_NOTE =
  "A range in today's dollars from the assumptions shown, not a promise of what markets or a plan will pay. Social Security is not included."

/** A pension as a projection counts it. */
export interface PensionInPlan extends Pension {
  payIn: PensionPayIn
  /** The monthly benefit at the age it starts, or null while it is unknown. */
  benefit: PensionBenefit | null
  /** The age the benefit starts: the plan's own, else the planned retirement age. */
  startsAge: number
  /** Counted in income at the age projected: its benefit is known and starts by then. */
  counted: boolean
}

export interface RetirementInput {
  today: IsoDate
  assumptions: RetirementAssumptions
  /** The counted balances of the owner's retirement and investment accounts. */
  retirementCents: number
  investmentCents: number
  /** Cash in savings accounts, or null without any savings account. */
  cashCents: number | null
  /** The emergency fund's target, or null when essentials are unknown. */
  emergencyTargetCents: number | null
  /** Monthly transfers found going to investment and retirement accounts, if any. */
  foundMonthlyContributionCents: number | null
  /** What a usual month takes to live on (living.ts); null with too little history. */
  usualMonthlySpendingCents: number | null
  /** Payments that end, whose money is theirs again from then on. */
  endings: Ending[]
  pensions: Pension[]
  /** The pay cadence Leeway found, for pension contributions per month. */
  payCadence: Cadence | null
  /** A paystub from the last six months shows what pay puts toward retirement. */
  paystubKnown: boolean
}

/** What savings a projection starts from. */
export interface StartingSavings {
  retirementCents: number
  investmentCents: number
  /** Cash savings beyond the emergency fund's target. */
  cashCents: number
  /** Cash left for emergencies and not counted: all of it while the target is unknown. */
  cashKeptCents: number
  totalCents: number
}

/** Monthly income at a retirement age, in today's dollars. */
export interface RetirementIncome {
  /** Pension benefits that have started by then. */
  pension: Band
  /** Savings drawn at the withdrawal rate. */
  savings: Band
  total: Band
}

/** A projection ready to show. */
export interface Projection {
  age: number
  /** The planned retirement age, as the owner set it. */
  retirementAge: number
  /** The age projected for: the planned one, or the owner's age once past it. */
  atAge: number
  yearsToGo: number
  startingSavings: StartingSavings
  contribution: { monthlyCents: number; source: 'entered' | 'found' | 'none' }
  /** What is wanted a month at the age projected, and what that comes to today, before any loan ends. */
  target: { monthlyCents: number; nowMonthlyCents: number; source: 'entered' | 'spending' } | null
  /** Yearly returns after inflation, in percent to one decimal. */
  realReturns: Band
  /** Savings at the age projected, in cents of today's dollars. */
  savingsAtRetirement: Band
  /** Each year from now to the age projected, for the chart. */
  band: BandPoint[]
  income: RetirementIncome
  /**
   * The age the last known pension starts, when one starts after the age
   * projected. Its benefit is not in the income then, so no verdict is given.
   */
  laterPensionAge: number | null
  /**
   * Nothing says what pay puts toward retirement: no pension, no recent
   * paystub and no monthly figure from the owner. No verdict is given then.
   */
  payrollUnknown: boolean
  /** Total income as a whole percent of the target; null when onTrack is. */
  coverage: Band | null
  /**
   * Null without a target, while payroll saving is unknown, while a
   * pension's benefit is unknown or starts later, and whenever a pension is
   * recorded and the middle case does not meet the target in full.
   */
  onTrack: OnTrack | null
  /** How far the middle case falls short of the target a month; null when onTrack is. */
  gapMonthlyCents: number | null
  /** The first later age (up to five years past the age projected) whose middle case meets the target. */
  laterAge: number | null
}

export interface RetirementPlan {
  /** What it was worked out from, so a screen can work out any other age or amount with this same function. */
  facts: RetirementInput
  /** Null until the owner gives a birth year. */
  projection: Projection | null
  /** The assumptions the projection used. */
  assumptions: RetirementAssumptions
  pensions: PensionInPlan[]
  /** Whether a pension is recorded; coaching reads this before saying anything about saving. */
  hasPension: boolean
  /** Recorded pensions whose monthly benefit is not known yet. */
  pensionsWithoutBenefit: number
  note: string
}

/** The owner's age this calendar year: a year early before their birthday, which a projection can bear. */
export function ageIn(today: IsoDate, birthYear: number): number {
  return Number(today.slice(0, 4)) - birthYear
}

function onTrackOf(midPercent: number): OnTrack {
  if (midPercent >= ON_TRACK_PERCENT) return 'on_track'
  return midPercent >= CLOSE_PERCENT ? 'close' : 'below_target'
}

/** Rounded to one decimal, for a return shown as a percent. */
const oneDecimal = (value: number) => Math.round(value * 10) / 10

/** Savings to draw on now; cash counts only beyond the emergency fund's target. */
function startingSavingsOf(input: RetirementInput): StartingSavings {
  const cash = Math.max(0, input.cashCents ?? 0)
  const target = input.emergencyTargetCents
  const cashCents = target === null ? 0 : Math.max(0, cash - target)
  return {
    retirementCents: input.retirementCents,
    investmentCents: input.investmentCents,
    cashCents,
    cashKeptCents: cash - cashCents,
    totalCents: input.retirementCents + input.investmentCents + cashCents,
  }
}

/** The contribution a projection uses, and where it came from. */
function contributionOf(input: RetirementInput): Projection['contribution'] {
  const entered = input.assumptions.monthlyContributionCents
  if (entered !== null) return { monthlyCents: entered, source: 'entered' }
  const found = input.foundMonthlyContributionCents
  if (found) return { monthlyCents: found, source: 'found' }
  return { monthlyCents: 0, source: 'none' }
}

/**
 * What the owner wants to live on some years from now: the income they
 * entered, as they entered it, else what they spend now less the loans that
 * have ended by then.
 */
export function targetIn(input: RetirementInput, years: number): Projection['target'] {
  const entered = input.assumptions.targetMonthlyIncomeCents
  if (entered !== null) {
    return { monthlyCents: entered, nowMonthlyCents: entered, source: 'entered' }
  }
  const spending = input.usualMonthlySpendingCents
  if (!spending || spending <= 0) return null
  const monthlyCents = spendingIn(spending, input.endings, years * 12)
  return { monthlyCents, nowMonthlyCents: spending, source: 'spending' }
}

/** The owner's age this year; null without a birth year, or with one still to come. */
export function ageOf({ today, assumptions }: RetirementInput): number | null {
  const age = assumptions.birthYear === null ? -1 : ageIn(today, assumptions.birthYear)
  // An age below zero is a typo, not a projection.
  return age >= 0 ? age : null
}

/** The same facts with this much more going into savings every month. */
export function withMore(input: RetirementInput, extraMonthlyCents: number): RetirementInput {
  const monthlyContributionCents = contributionOf(input).monthlyCents + extraMonthlyCents
  return { ...input, assumptions: { ...input.assumptions, monthlyContributionCents } }
}

/**
 * Each pension as it stands for an owner who stops working at `atAge`: its
 * benefit at the age it starts, and whether it has started by then. A pension
 * with no start age of its own starts at the planned retirement age, or when
 * they stop if that is later. Service counts only until they stop. `age` is
 * null without a birth year, when only the service so far is counted.
 */
export function pensionsAt(
  input: RetirementInput,
  age: number | null,
  atAge: number,
): PensionInPlan[] {
  return input.pensions.map((pension) => {
    const startsAge = pension.plan.benefitAge ?? Math.max(input.assumptions.retirementAge, atAge)
    const worked = age === null ? null : Math.min(startsAge, atAge) - age
    const benefit = pensionBenefit(pension.plan, worked)
    return {
      ...pension,
      payIn: pensionPayIn(pension.plan, input.payCadence),
      benefit,
      startsAge,
      counted: benefit !== null && startsAge <= atAge,
    }
  })
}

/** The age projected for: the planned retirement age, or the owner's own age once past it. */
export function projectedAge(age: number, retirementAge: number): number {
  return Math.max(age, retirementAge)
}

/** The age the last known pension starts, when one starts after the age projected. */
export function laterPensionAgeOf(pensions: PensionInPlan[]): number | null {
  const later = pensions.filter((pension) => pension.benefit !== null && !pension.counted)
  return later.length === 0 ? null : Math.max(...later.map((pension) => pension.startsAge))
}

/** What the pensions that have started by an age pay each month. */
export function pensionIncome(pensions: PensionInPlan[], byAge: number): Band {
  return pensions
    .filter(({ benefit, startsAge }) => benefit !== null && startsAge <= byAge)
    .reduce((sum, { benefit }) => addBands(sum, benefit!), ZERO_BAND)
}

/** Savings each year from now to a retirement age, ending with the balance then. */
export function savingsTo(input: RetirementInput, age: number, until: number): BandPoint[] {
  const { returnPercent, inflationPercent } = input.assumptions
  const growth = {
    balanceCents: startingSavingsOf(input).totalCents,
    monthlyContributionCents: contributionOf(input).monthlyCents,
    years: until - age,
    returnPercent,
    inflationPercent,
  }
  return growthBand(growth, age)
}

/** What savings pay each month when a share of them is drawn each year. */
export const monthlyDraw = (cents: number, withdrawalPercent: number): number =>
  Math.round((cents * withdrawalPercent) / 100 / 12)

/** Monthly income at a retirement age, from the savings then and the pensions started by then. */
function incomeOf(
  input: RetirementInput,
  savingsAtRetirement: Band,
  pensions: PensionInPlan[],
  atAge: number,
): RetirementIncome {
  const { withdrawalPercent } = input.assumptions
  const savings = mapBand(savingsAtRetirement, (cents) => monthlyDraw(cents, withdrawalPercent))
  const pension = pensionIncome(pensions, atAge)
  return { pension, savings, total: addBands(pension, savings) }
}

/** The balance at the last point of a band, without its age. */
function finalBand(band: BandPoint[]): Band {
  const { low, mid, high } = band.at(-1)!
  return { low, mid, high }
}

/**
 * The first age up to five years past the one projected whose middle case
 * meets the target, with savings growing and service adding up for the extra
 * years. Always older than the owner is now. Offered as one choice the owner
 * can weigh, never as advice to save more.
 */
function laterAgeOf(input: RetirementInput, age: number): number | null {
  const from = projectedAge(age, input.assumptions.retirementAge)
  for (let later = from + 1; later <= from + LATER_YEARS; later++) {
    const savings = finalBand(savingsTo(input, age, later))
    const income = incomeOf(input, savings, pensionsAt(input, age, later), later)
    if (income.total.mid >= (targetIn(input, later - age)?.monthlyCents ?? Infinity)) return later
  }
  return null
}

/**
 * Whether pay's part in retirement saving is unknown: no pension recorded, no
 * recent paystub, and no monthly contribution the owner entered (which may be
 * zero, for an owner with no plan at work).
 */
function payrollUnknownOf(input: RetirementInput, pensions: PensionInPlan[]): boolean {
  if (pensions.length > 0 || input.paystubKnown) return false
  return input.assumptions.monthlyContributionCents === null
}

/**
 * Whether the income can be judged against the target. Saving from pay that
 * Leeway cannot see could cover the gap, and so could a pension with no known
 * benefit, or one that starts later. And a pension is retirement saving: with
 * one recorded, only a target met in full is said, never a shortfall.
 */
function canJudge(
  target: Projection['target'],
  pensions: PensionInPlan[],
  income: RetirementIncome,
  payrollUnknown: boolean,
): target is NonNullable<Projection['target']> {
  if (target === null || payrollUnknown) return false
  if (pensions.length === 0) return true
  const allCounted = pensions.every((pension) => pension.counted)
  return allCounted && income.total.mid >= target.monthlyCents
}

function projectionOf(input: RetirementInput, pensions: PensionInPlan[], age: number): Projection {
  const { retirementAge, inflationPercent, returnPercent } = input.assumptions
  const atAge = projectedAge(age, retirementAge)
  const target = targetIn(input, atAge - age)
  const band = savingsTo(input, age, atAge)
  const savingsAtRetirement = finalBand(band)
  const income = incomeOf(input, savingsAtRetirement, pensions, atAge)
  const payrollUnknown = payrollUnknownOf(input, pensions)
  const judged = canJudge(target, pensions, income, payrollUnknown)
  const coverage = judged
    ? mapBand(income.total, (cents) => Math.round((cents / target.monthlyCents) * 100))
    : null
  const short = judged && income.total.mid < target.monthlyCents

  return {
    age,
    retirementAge,
    atAge,
    yearsToGo: atAge - age,
    startingSavings: startingSavingsOf(input),
    contribution: contributionOf(input),
    target,
    realReturns: mapBand(caseReturns(returnPercent), (r) =>
      oneDecimal(realReturnPercent(r, inflationPercent)),
    ),
    savingsAtRetirement,
    band,
    income,
    laterPensionAge: laterPensionAgeOf(pensions),
    payrollUnknown,
    coverage,
    onTrack: coverage ? onTrackOf(coverage.mid) : null,
    gapMonthlyCents: judged ? Math.max(0, target.monthlyCents - income.total.mid) : null,
    laterAge: short ? laterAgeOf(input, age) : null,
  }
}

export function retirementPlan(input: RetirementInput): RetirementPlan {
  const { retirementAge } = input.assumptions
  const age = ageOf(input)
  const pensions = pensionsAt(
    input,
    age,
    age === null ? retirementAge : projectedAge(age, retirementAge),
  )
  return {
    facts: input,
    projection: age === null ? null : projectionOf(input, pensions, age),
    assumptions: input.assumptions,
    pensions,
    hasPension: pensions.length > 0,
    pensionsWithoutBenefit: pensions.filter((pension) => pension.benefit === null).length,
    note: PROJECTION_NOTE,
  }
}
