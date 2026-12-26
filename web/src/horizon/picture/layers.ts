// The money in checking on each day ahead, as layers: what each dollar there
// is waiting for. Bills leave on the day they are due, spending money drains
// evenly until payday, and what nothing needs stays. The six weeks' picture
// draws these, and the day under the pointer reads them. Pure.

import { addDays, daysBetween, type IsoDate } from '../../../../server/src/lib/dates'
import { DAYS_PER_MONTH } from '../../../../server/src/lib/periods'
import type { Horizon, Outcome } from '../outcome'

/** What a layer's money is for; `spare` is what the stretch does not need. */
export type LayerKind = 'spare' | 'bills' | 'everyday' | 'fun'

/** Bottom to top, as they are stacked. */
export const LAYERS: readonly LayerKind[] = ['spare', 'bills', 'everyday', 'fun']

export type Layers = Record<LayerKind, number>

/** One stretch ready to draw: its days, and what comes due that is still to pay. */
export interface DrawnStretch {
  /** Days from today to its first day, and to the day after its last. */
  startDay: number
  endDay: number
  paid: boolean
  startCents: number
  due: { name: string; day: number; cents: number }[]
  everydayCents: number
  funCents: number
  spareCents: number
  /** What stays in checking through it for a later paycheck that falls short. */
  keptCents: number
}

/** What a paycheck, and the ones before it, keep past the next payday for one that falls short. */
const keptThrough = ({ kept }: Outcome, from: IsoDate): number =>
  kept
    .filter((one) => (one.from ?? '') <= from && one.payday > from)
    .reduce((sum, one) => sum + one.cents, 0)

/**
 * The stretches as the owner's choice leaves them. In the one running, the
 * cards' and savings' money is gone already, sent today, and fun money is a
 * layer of its own; a paycheck still to come has one layer for all everyday
 * spending. A payment to a card cleared by then is left out.
 */
export function drawnStretches(horizon: Horizon, outcome: Outcome): DrawnStretch[] {
  const { today, paychecks, now } = horizon
  return (paychecks?.stretches ?? []).map((stretch, index) => {
    const running = !stretch.paid
    const { funCents, unplannedCents } = outcome.share
    const due = stretch.due
      // Paid today with the rest of what goes to the cards.
      .filter((item) =>
        running ? item.accountId === null : !outcome.paidOff.has(item.accountId ?? ''),
      )
      .map((item) => ({
        name: item.name,
        day: Math.max(0, daysBetween(today, item.date)),
        cents: item.amountCents,
      }))
    return {
      startDay: daysBetween(today, stretch.from),
      endDay: daysBetween(today, addDays(stretch.to, 1)),
      paid: stretch.paid,
      startCents: stretch.startCents,
      due,
      everydayCents: running
        ? Math.max(0, stretch.everydayCents - now.funLeftCents)
        : stretch.everydayCents,
      funCents: running ? funCents : 0,
      spareCents: running ? unplannedCents : outcome.spareCents[index]!,
      keptCents: running ? paychecks!.heldCents : keptThrough(outcome, stretch.from),
    }
  })
}

/** What a stretch holds in checking `day` days from today, by what it is for. */
export function layersAt(stretch: DrawnStretch, day: number): Layers {
  const length = Math.max(1, stretch.endDay - stretch.startDay)
  const left = Math.min(1, Math.max(0, (stretch.endDay - day) / length))
  const bills = stretch.due.filter((item) => item.day > day)
  return {
    // Below zero there is nothing spare to draw: the label says how short it is.
    spare: Math.max(0, stretch.spareCents),
    bills: bills.reduce((sum, item) => sum + item.cents, stretch.keptCents),
    everyday: stretch.everydayCents * left,
    fun: stretch.funCents * left,
  }
}

/** All of it together. */
export const heldAt = (layers: Layers): number =>
  LAYERS.reduce((sum, kind) => sum + layers[kind], 0)

/** How tall a stretch stands on its first day: its money, and any kept for it from before. */
export const startsWith = (stretch: DrawnStretch): number =>
  Math.max(stretch.startCents, heldAt(layersAt(stretch, stretch.startDay)))

/** One layer's outline: where its bottom and top edges are on each day drawn. */
export interface LayerArea {
  kind: LayerKind
  edge: { day: number; bottom: number; top: number }[]
}

/** A moment just before a day, where a bill due on it is still in checking. */
const JUST_BEFORE = 1e-3

/** Every layer of a stretch with anything in it, stacked, with a step where each bill leaves. */
export function layerAreas(stretch: DrawnStretch): LayerArea[] {
  const { startDay, endDay } = stretch
  const steps = stretch.due
    .map((item) => item.day)
    .filter((day) => day > startDay && day < endDay)
    .flatMap((day) => [day - JUST_BEFORE, day])
  const days = [...new Set([startDay, ...steps, endDay - JUST_BEFORE])].sort((a, b) => a - b)
  const stacks = days.map((day) => ({ day, layers: layersAt(stretch, day) }))
  return LAYERS.map((kind, index) => ({
    kind,
    edge: stacks.map(({ day, layers }) => {
      const below = LAYERS.slice(0, index).reduce((sum, one) => sum + layers[one], 0)
      return { day, bottom: below, top: below + layers[kind] }
    }),
  })).filter((area) => area.edge.some(({ bottom, top }) => top > bottom))
}

/** The stretch a day falls in; the last one for a day past the end. */
export function stretchOn(stretches: DrawnStretch[], day: number): DrawnStretch | undefined {
  return stretches.find((stretch) => day < stretch.endDay) ?? stretches.at(-1)
}

/** What is still owed `day` days from today, on a straight line between the months worked out. */
export function owedOnDay(owedByMonth: number[], day: number): number {
  const month = day / DAYS_PER_MONTH
  const from = owedByMonth[Math.min(Math.floor(month), owedByMonth.length - 1)] ?? 0
  const to = owedByMonth[Math.min(Math.floor(month) + 1, owedByMonth.length - 1)] ?? 0
  return from + (to - from) * (month % 1)
}
