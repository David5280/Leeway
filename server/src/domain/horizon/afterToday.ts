// The paychecks ahead once today's payment to the cards is in. A card it
// clears has nothing due later, and what it pays on any other counts toward
// that card's minimum already billed, so no later paycheck finds the same
// money twice. A minimum it only starts on is named, with the paycheck that
// has to find the rest. The server's plan and the app's answer to every drag
// both come from here. Pure.

import type { IsoDate } from '../../lib/dates.js'
import { debtsAfter } from '../playbook/debtsAfter.js'
import { paidOffBy, type AheadFacts } from './ahead.js'
import { coverShort, type Kept } from './coverShort.js'
import { laterFinishes, type LaterFinish } from './laterFinish.js'
import { sparesOf, tightestPaycheck, type DueItem, type Stretch } from './stretches.js'

type Facts = Pick<AheadFacts, 'debts' | 'payoffOrder'>

/** A card's minimum that today's payment only starts on. */
export interface MinimumLeft {
  accountId: string
  name: string
  /** What it still needs. */
  leftCents: number
  dueDate: IsoDate
  /** The payday that has to find it. */
  payday: IsoDate
  /** Whether that paycheck can, with everything else it has to pay. */
  covered: boolean
}

export interface PaychecksAfter {
  /** Each with only what is still due out of it. */
  stretches: Stretch[]
  /** What each leaves spare once it covers one that falls short. */
  spareCents: number[]
  kept: Kept[]
  /** The place in `stretches` of the paycheck with the least to spare. */
  tightest: number | null
  /** Statements free of interest that one of them can still finish in time (laterFinish.ts). */
  finishes: LaterFinish[]
  /** Card minimums today's payment only starts on. */
  minimums: MinimumLeft[]
}

/** What today's payment puts on each card and loan, by account id. */
function paidToday({ debts, payoffOrder }: Facts, toCardsCents: number): Map<string, number> {
  const before = debtsAfter(debts, 0, payoffOrder)
  const after = debtsAfter(debts, toCardsCents, payoffOrder)
  return new Map(
    before.map((debt, index) => [debt.accountId, debt.paydownCents - after[index]!.paydownCents]),
  )
}

/** The stretches with what today's payment covers taken off what is due in them. */
function stillDue(
  stretches: Stretch[],
  paid: Map<string, number>,
  cleared: Set<string>,
): Stretch[] {
  /** What of a billed minimum is left; one not billed yet is no smaller for paying today. */
  const leftOf = (item: DueItem): number =>
    item.estimated ? item.amountCents : item.amountCents - (paid.get(item.accountId ?? '') ?? 0)
  return stretches.map((stretch) => ({
    ...stretch,
    due: stretch.due
      .filter((item) => !cleared.has(item.accountId ?? ''))
      // What is due before payday is what today's payment is made of, so it stays whole there.
      .map((item) => (stretch.paid ? { ...item, amountCents: leftOf(item) } : item))
      .filter((item) => item.amountCents > 0),
  }))
}

/** The minimums still due on a card paid today; one its paycheck pays with the whole statement is left out. */
function minimumsLeft(
  { debts }: Facts,
  paid: Map<string, number>,
  { stretches, spareCents, finishes }: Omit<PaychecksAfter, 'minimums' | 'tightest' | 'kept'>,
): MinimumLeft[] {
  const finished = new Set(finishes.map((one) => one.accountId))
  const started = debts.filter(
    ({ accountId }) => paid.get(accountId)! > 0 && !finished.has(accountId),
  )
  return stretches.flatMap((stretch, index) =>
    started.flatMap(({ accountId, name }): MinimumLeft[] => {
      const item = stretch.due.find((one) => one.accountId === accountId && !one.estimated)
      if (!stretch.paid || !item) return []
      const { amountCents: leftCents, date: dueDate } = item
      const covered = spareCents[index]! >= 0
      return [{ accountId, name, leftCents, dueDate, payday: stretch.from, covered }]
    }),
  )
}

/** The paychecks once `toCardsCents` is sent today, with `heldCents` kept in checking for one that falls short. */
export function paychecksAfter(
  stretches: Stretch[],
  facts: Facts,
  { toCardsCents, heldCents }: { toCardsCents: number; heldCents: number },
): PaychecksAfter {
  const paid = paidToday(facts, toCardsCents)
  const left = stillDue(stretches, paid, paidOffBy(facts, toCardsCents))
  const { spareCents, kept } = coverShort(left, sparesOf(left), heldCents)
  const finishes = laterFinishes(facts, toCardsCents, left, spareCents)
  const after = { stretches: left, spareCents, finishes }
  return {
    ...after,
    kept,
    tightest: tightestPaycheck(left, spareCents),
    minimums: minimumsLeft(facts, paid, after),
  }
}
