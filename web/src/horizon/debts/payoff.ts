// The debts page's figures, worked out in the browser as the owner drags what
// they pay a month, by the very function Home's date comes from (debtsAhead).
// With nothing more or less a month it is their own plan, so the page always
// starts on the date every other screen gives. Pure.

import { debtsAhead, type DebtsAhead } from '../../../../server/src/domain/horizon/ahead'
import { payoffMonth } from '../../../../server/src/domain/payoff'
import { costsWithin } from '../../../../server/src/domain/retirement/freeMoney'
import type { DebtPlans } from '../../api/client'
import type { Horizon } from '../outcome'

export type { DebtsAhead }

/** The months ahead for each debt, paying this much more or less than the plan; null with no plan yet. */
export const payoffOf = ({ ahead }: Horizon, moreCents: number): DebtsAhead | null =>
  ahead && debtsAhead(ahead.facts, ahead.choice, moreCents)

/** The loans that end while these debts still owe, so their payments join in. */
export const joiningOf = ({ ahead }: Horizon, { months }: Pick<DebtsAhead, 'months'>) =>
  (ahead?.facts.endings ?? []).filter(({ inMonths }) => inMonths < (months ?? Infinity))

/** The yearly costs paid while these debts still owe, which hold them back. */
export const costsOf = ({ ahead }: Horizon, { months }: Pick<DebtsAhead, 'months'>) =>
  costsWithin(ahead?.facts.costs ?? [], months)

/** What is owed in all after some months; index 0 is now. */
export const owedAfter = ({ debts }: DebtsAhead, month: number): number =>
  debts.reduce((sum, debt) => sum + (debt.owedByMonth[month] ?? 0), 0)

/** The slider moves by this much a month. */
export const STEP_CENTS = 2_500
/** The slider reaches at least this much more a month, however little the plan pays. */
const LEAST_REACH_CENTS = 50_000
/** What the page tries for the owner, to see at a glance what more would do. */
const TRIES_CENTS = [5_000, 10_000, 25_000] as const

/** How far below and above the plan the slider goes: from the minimums to about twice the plan. */
export function moreRange(planned: DebtsAhead): { least: number; most: number } {
  const beyondMinimums = planned.monthlyCents - planned.minimumsCents
  const reach = Math.min(owedAfter(planned, 0), Math.max(LEAST_REACH_CENTS, planned.monthlyCents))
  return {
    // Adding 0 keeps a plan at its minimums from starting at minus zero.
    least: -Math.floor(beyondMinimums / STEP_CENTS) * STEP_CENTS + 0,
    most: Math.ceil(reach / STEP_CENTS) * STEP_CENTS,
  }
}

/** What a pace changes against the plan. */
export interface Gain {
  /** Months sooner, below 0 for later; null when either never gets there. */
  monthsSooner: number | null
  /** Interest saved, below 0 for more to pay. */
  interestCents: number
}

export const gainOf = (planned: DebtsAhead, now: DebtsAhead): Gain => ({
  monthsSooner: planned.months === null || now.months === null ? null : planned.months - now.months,
  interestCents: planned.totalInterestCents - now.totalInterestCents,
})

/** Each amount more a month the page tries, with what it leads to. */
export function triesOf(horizon: Horizon, planned: DebtsAhead) {
  const { most } = moreRange(planned)
  return TRIES_CENTS.filter((cents) => cents <= most).map((moreCents) => {
    return { moreCents, gain: gainOf(planned, payoffOf(horizon, moreCents)!) }
  })
}

/** The fewest and most months drawn: a quick payoff reads as quick, and decades still fit. */
const DRAWN = { least: 6, most: 120 } as const

/** How many months the drawing covers, so both the plan and the pace tried end on it. */
export function monthsDrawn(...paces: Pick<DebtsAhead, 'months'>[]): number {
  const longest = Math.max(...paces.map(({ months }) => months ?? Infinity))
  return Math.min(DRAWN.most, Math.max(DRAWN.least, longest))
}

/** A debt as a layer of what is owed: its edges at each month drawn. */
export interface DebtLayer {
  id: string
  name: string
  /** Its place in the order they are paid off, first at 0. */
  place: number
  edge: { month: number; bottom: number; top: number }[]
}

/** The debts stacked, the first one gone on top, so the ones under it keep their shape. */
export function layersOf({ debts }: DebtsAhead, span: number): DebtLayer[] {
  const months = Array.from({ length: span + 1 }, (_, month) => month)
  const below = months.map(() => 0)
  return debts
    .map((debt, place) => ({ debt, place }))
    .reverse()
    .map(({ debt: { id, name, owedByMonth }, place }) => ({
      id,
      name,
      place,
      edge: months.map((month) => {
        const bottom = below[month]!
        const top = bottom + (owedByMonth[month] ?? 0)
        below[month] = top
        return { month, bottom, top }
      }),
    }))
}

/** One debt's row under the drawing: when it is gone, and what it costs until then. */
export interface DebtRow {
  id: string
  name: string
  isCard: boolean
  owedCents: number
  aprBps: number
  months: number | null
  /** Its month, as a date; null when it is never paid off. */
  goneIn: string | null
  interestCents: number
  /** Its place among the debts the plan pays early; null for one left to its own schedule. */
  place: number | null
}

/**
 * Every debt with its end: the ones the plan pays early, first to last, then
 * the rest on their own schedule. A card that carries nothing has no end to show.
 */
export function rowsOf(today: string, payoff: DebtsAhead | null, plans: DebtPlans): DebtRow[] {
  const termsOf = new Map(plans.debts.map((debt) => [debt.id, debt]))
  const early = payoff?.debts ?? []
  const row = (
    { id, name, months, interestCents }: DebtPlans['minimumsOnly']['debts'][number],
    owedCents: number,
    place: number | null,
  ): DebtRow[] => {
    const terms = termsOf.get(id)
    if (!terms) return []
    const { type, aprBps } = terms
    const isCard = type === 'credit'
    const goneIn = payoffMonth(today, months)
    return [{ id, name, isCard, owedCents, aprBps, months, goneIn, interestCents, place }]
  }
  const paidEarly = new Set(early.map((debt) => debt.id))
  return [
    ...early.flatMap((debt, place) => row(debt, debt.owedByMonth[0]!, place)),
    ...plans.minimumsOnly.debts
      .filter(({ id }) => !paidEarly.has(id))
      .flatMap((debt) => row(debt, termsOf.get(debt.id)!.balanceCents, null)),
  ]
}
