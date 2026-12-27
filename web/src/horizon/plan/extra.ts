// Where money the plan never counted on should go, such as a tax refund, a
// bonus or a gift: the debts first, the one that extra goes to today before
// the rest, then each goal down the owner's list, as today's moves give spare
// cash a job once it is in the bank (horizon/extraCash.ts). What the owner
// keeps for fun comes off before any of it, at its true price. Pure.

import {
  CARDS,
  goalsAfter,
  lookAhead,
  type Ahead,
  type AheadFacts,
} from '../../../../server/src/domain/horizon/ahead'
import { debtsAfter } from '../../../../server/src/domain/playbook/debtsAfter'
import { Purse } from '../../../../server/src/domain/playbook/splitLine'
import { rateWords } from '../../../../server/src/domain/playbook/splitCards'
import { monthsWords } from '../Moved'
import type { Horizon } from '../outcome'
import type { Stair } from './Stairs'

type Plan = NonNullable<Horizon['ahead']>

/** One place the money goes. */
export type ExtraUse =
  | { to: 'debt'; id: string; name: string; cents: number; aprBps: number | null; done: boolean }
  | { to: 'goal'; id: string; name: string; cents: number; done: boolean }

export interface ExtraAtWork {
  uses: ExtraUse[]
  /** What nothing on the list needs. */
  leftCents: number
  /** The months ahead with it at work. */
  ahead: Ahead
}

/** What each debt takes of `cents` paid on top of today's payment. */
function debtUses(facts: AheadFacts, todayCents: number, cents: number): ExtraUse[] {
  const before = debtsAfter(facts.debts, todayCents, facts.payoffOrder)
  const after = debtsAfter(facts.debts, todayCents + cents, facts.payoffOrder)
  return before
    .map(({ accountId, name, aprBps, paydownCents }, i) => {
      const leftCents = after[i]!.paydownCents
      return {
        ...{ to: 'debt' as const, id: accountId, name, aprBps },
        ...{ cents: paydownCents - leftCents, done: leftCents === 0 },
      }
    })
    .filter((use) => use.cents > 0)
}

/** Every dollar of `extraCents` given its best job, on top of what the plan does today. */
export function putToWork({ facts, choice }: Plan, extraCents: number): ExtraAtWork {
  const purse = new Purse(extraCents)
  // An owner who pays their cards only the minimum saves the rest instead.
  const debts = facts.minimumsOnly ? [] : debtUses(facts, choice.toCardsCents, extraCents)
  const toDebtsCents = purse.take(debts.reduce((sum, use) => sum + use.cents, 0))
  const goals = goalsAfter(facts.goals, choice).goals.map((goal) => {
    const cents = purse.take(goal.remainingCents)
    const done = cents === goal.remainingCents
    return { to: 'goal' as const, id: goal.id, name: goal.name, cents, done }
  })
  const toGoalsCents = goals.reduce((sum, use) => sum + use.cents, 0)
  return {
    uses: [...debts, ...goals.filter((use) => use.cents > 0)],
    leftCents: purse.left,
    ahead: lookAhead(facts, {
      order: choice.order,
      toCardsCents: choice.toCardsCents + toDebtsCents,
      toGoalsCents: choice.toGoalsCents + toGoalsCents,
    }),
  }
}

/** What going from one course to another changes. */
export interface Change {
  /** Interest saved; below 0 when it costs more. */
  savedCents: number
  /** Months sooner the debts are gone; below 0 when later, 0 when either never gets there. */
  soonerMonths: number
}

export function changeFrom(from: Ahead, to: Ahead): Change {
  const [was, is] = [from.doneIn[CARDS] ?? null, to.doneIn[CARDS] ?? null]
  return {
    savedCents: from.interestCents - to.interestCents,
    soonerMonths: was === null || is === null ? 0 : was - is,
  }
}

/** The money as steps down from what came in: fun first, then each use, then what is left. */
export function extraSteps(
  { uses, leftCents, ahead }: ExtraAtWork,
  planned: Ahead,
  funCents: number,
): Stair[] {
  const parts: Omit<Stair, 'from' | 'to'>[] = [
    { name: 'For fun', tone: 'fun' as const, cents: funCents, about: 'For anything you like.' },
    ...uses.map((use) => ({
      ...{ name: use.name, cents: use.cents },
      tone: use.to === 'debt' ? ('owe' as const) : ('goal' as const),
      about: use.to === 'debt' ? debtWords(use) : goalWords(use, planned, ahead),
    })),
    {
      ...{ name: 'Left to invest', tone: 'free' as const, cents: leftCents },
      about: 'Everything on your list is done, so this can grow.',
    },
  ].filter((part) => part.cents > 0)
  const all = parts.reduce((sum, part) => sum + part.cents, 0)
  let left = all
  const steps = parts.map((part) => {
    const to = left / all
    left -= part.cents
    return { ...part, from: left / all, to }
  })
  return [{ name: 'What comes in', tone: 'save', cents: all, from: 0, to: 1 }, ...steps]
}

type DebtUse = Extract<ExtraUse, { to: 'debt' }>

function debtWords({ aprBps, done }: DebtUse): string | undefined {
  if (!aprBps) return done ? 'Paid off.' : undefined
  const rate = rateWords(aprBps)
  return done ? `Paid off, so its ${rate} a year stops.` : `Costs you ${rate} a year.`
}

function goalWords({ id, done }: ExtraUse, planned: Ahead, ahead: Ahead): string | undefined {
  if (done) return 'Done now.'
  const [was, is] = [planned.doneIn[id] ?? null, ahead.doneIn[id] ?? null]
  return was !== null && is !== null && was > is
    ? `Done ${monthsWords(was - is)} sooner.`
    : undefined
}
