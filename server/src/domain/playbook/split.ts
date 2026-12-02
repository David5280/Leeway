// The paycheck split: every dollar of the new paycheck given a job, in the
// order that costs the least interest and reaches goals soonest. Pure.
// Suggestions only: nothing here, or anywhere, moves money.
//
// The order, each step taking what it needs from what is still left:
//   1. Musts: bills due before the next payday, each card or loan minimum due
//      by then, and everyday spending (what is usually spent between paydays,
//      cards included). When these outrun the paycheck, nothing else gets a
//      dollar and the split says how far short it is.
//   2. What the budget already holds back for goals and sinking funds.
//   3. A starter emergency cushion of one month of essentials, so a surprise
//      bill does not land on a card at card rates.
//   4. Extra toward debt, highest rate first (the avalanche): each dollar
//      there saves the most interest. Debts at a low rate are left to their
//      minimums, since saving or investing earns about as much.
//   5. The rest of the emergency fund, then open goals.
//   6. Whatever is still left, to savings or investing.
//
// Card spending comes out of everyday spending, so a card's line is the
// amount to bring its balance down by: paid on top of what is charged to it.

import type { IsoDate } from '../../lib/dates.js'

/** Below this yearly rate, extra money goes to saving instead of paying a debt down early. */
export const LOW_RATE_BPS = 600

export const SPLIT_KINDS = [
  'bill',
  'debt',
  'everyday',
  'set_aside',
  'emergency_fund',
  'goal',
  'savings',
] as const

export type SplitKind = (typeof SPLIT_KINDS)[number]

export interface SplitLine {
  kind: SplitKind
  /** What it is for, in plain words: a bill's, debt's or goal's name, or the kind's own. */
  label: string
  amountCents: number
  /** Why this amount, in one short line. Never a date: the app formats dueDate. */
  reason: string
  /** The card or loan a debt line pays; null for every other kind. */
  accountId: string | null
  /** The goal or sinking fund a set-aside, emergency fund or goal line saves toward, when there is one. */
  goalId: string | null
  /** A bill's or a debt minimum's due date; null otherwise. */
  dueDate: IsoDate | null
  /** For a debt line, the minimum due before payday within amountCents; 0 when none is due. */
  minimumCents: number
}

export interface PaycheckSplit {
  paycheckCents: number
  lines: SplitLine[]
  /** How far the musts (bills, minimums and everyday spending) outrun the paycheck; 0 when they fit. */
  shortCents: number
}

export interface SplitBill {
  name: string
  amountCents: number
  /** Always a date for a bill in the plan; typed as the plan's line is. */
  dueDate: IsoDate | null
}

export interface SplitDebt {
  accountId: string
  name: string
  /** What is worth paying down early: the debt carried, never new charges (splitDebts.ts). */
  paydownCents: number
  /** Yearly rate in basis points; null when unknown, which leaves it to its minimum. */
  aprBps: number | null
  /** The minimum due before the next payday, and when; 0 and null when none is. */
  minimumDueCents: number
  dueDate: IsoDate | null
}

export interface SplitSetAside {
  goalId: string
  name: string
  /** One paycheck's share of what the budget holds back. */
  amountCents: number
  kind: 'set_aside' | 'sinking_fund'
}

export interface SplitFacts {
  paycheckCents: number
  /** This pay period's bills, paid or not. */
  bills: SplitBill[]
  debts: SplitDebt[]
  /** Usual spending in one pay period beyond the tracked bills, cards included. */
  everydayCents: number
  setAsides: SplitSetAside[]
  /** Null when essential spending is not known yet, so the fund cannot be sized. */
  emergency: {
    goalId: string | null
    /** What the fund is short of one month of essentials. */
    starterShortCents: number
    /** What the fund is short of its full target. */
    shortCents: number
  } | null
  /** Open goals other than the emergency fund, most pressing first. */
  goals: { goalId: string; name: string; remainingCents: number }[]
}

/** A rate in basis points as words: 2499 is "24.99%". */
const rateWords = (bps: number) => `${(bps / 100).toFixed(2).replace(/\.?0+$/, '')}%`

const line = (
  fields: Partial<SplitLine> & Pick<SplitLine, 'kind' | 'label' | 'amountCents' | 'reason'>,
): SplitLine => ({
  accountId: null,
  goalId: null,
  dueDate: null,
  minimumCents: 0,
  ...fields,
})

/** Debts worth paying down early, highest rate first; ties go to the smaller balance, cleared sooner. */
function avalancheOrder(debts: SplitDebt[]): SplitDebt[] {
  return debts
    .filter((debt) => debt.aprBps !== null && debt.aprBps >= LOW_RATE_BPS && debt.paydownCents > 0)
    .sort((a, b) => b.aprBps! - a.aprBps! || a.paydownCents - b.paydownCents)
}

/** What each debt is given: its minimum, then any extra from the avalanche, in avalanche order. */
function debtLines(debts: SplitDebt[], extra: Map<string, number>): SplitLine[] {
  const ranked = avalancheOrder(debts).map((debt) => debt.accountId)
  // Ranked debts first, highest rate first; the rest keep their order after them.
  const place = (debt: SplitDebt) => {
    const rank = ranked.indexOf(debt.accountId)
    return rank === -1 ? ranked.length : rank
  }
  return [...debts]
    .sort((a, b) => place(a) - place(b))
    .map((debt) => {
      const extraCents = extra.get(debt.accountId) ?? 0
      const amountCents = debt.minimumDueCents + extraCents
      return { debt, extraCents, amountCents }
    })
    .filter(({ amountCents }) => amountCents > 0)
    .map(({ debt, extraCents, amountCents }) =>
      line({
        kind: 'debt',
        label: debt.name,
        amountCents,
        reason: debtReason(debt, extraCents, ranked.indexOf(debt.accountId)),
        accountId: debt.accountId,
        dueDate: debt.minimumDueCents > 0 ? debt.dueDate : null,
        minimumCents: debt.minimumDueCents,
      }),
    )
}

/** Why a debt gets what it gets: its minimum, the avalanche's extra, or both. */
function debtReason(debt: SplitDebt, extraCents: number, rank: number): string {
  const minimum = 'The minimum due before payday, so there is no late fee.'
  if (extraCents === 0) return minimum
  const rate = rateWords(debt.aprBps!)
  const why =
    rank === 0
      ? `Your highest rate, at ${rate}, so each extra dollar here saves the most interest.`
      : `Your next highest rate, at ${rate}, once the costlier debt is paid off.`
  return debt.minimumDueCents > 0 ? `The minimum due before payday, plus extra. ${why}` : why
}

/** What is left of the paycheck; each step takes the lesser of what it needs and that. */
class Purse {
  constructor(public left: number) {}

  take(needCents: number): number {
    const cents = Math.min(this.left, Math.max(0, needCents))
    this.left -= cents
    return cents
  }
}

/** The budget's set-asides, as far as the paycheck reaches; `held` records each goal's share. */
function setAsideLines(facts: SplitFacts, purse: Purse, held: Map<string, number>): SplitLine[] {
  return facts.setAsides.flatMap((aside) => {
    const amountCents = purse.take(aside.amountCents)
    held.set(aside.goalId, amountCents)
    if (amountCents === 0) return []
    const reason =
      aside.kind === 'sinking_fund'
        ? "This paycheck's share of what you set aside for it."
        : "This paycheck's share of what your budget holds back for this goal."
    return [
      line({ kind: 'set_aside', label: aside.name, amountCents, reason, goalId: aside.goalId }),
    ]
  })
}

/** The emergency fund's line from its starter and its rest; none when both are 0. */
function emergencyLine(goalId: string | null, starter: number, rest: number): SplitLine[] {
  if (starter + rest === 0) return []
  const reason =
    rest === 0
      ? "A first month of essentials set aside, so a surprise bill doesn't land on a card."
      : 'Building your emergency fund toward its target.'
  return [
    line({
      kind: 'emergency_fund',
      label: 'Emergency fund',
      amountCents: starter + rest,
      reason,
      goalId,
    }),
  ]
}

/** Open goals beyond what their set-asides already hold, as far as the paycheck reaches. */
function goalLines(facts: SplitFacts, purse: Purse, held: Map<string, number>): SplitLine[] {
  return facts.goals.flatMap((goal) => {
    const amountCents = purse.take(goal.remainingCents - (held.get(goal.goalId) ?? 0))
    if (amountCents === 0) return []
    const reason = 'Toward this goal, with costly debt and the emergency fund covered.'
    return [line({ kind: 'goal', label: goal.name, amountCents, reason, goalId: goal.goalId })]
  })
}

/** The musts: bills due before payday and everyday spending (debt minimums are added by debtLines). */
function mustLines(facts: SplitFacts): { bills: SplitLine[]; everyday: SplitLine } {
  const bills = facts.bills.map((bill) =>
    line({
      kind: 'bill',
      label: bill.name,
      amountCents: bill.amountCents,
      reason: 'Due before your next payday.',
      dueDate: bill.dueDate,
    }),
  )
  const everyday = line({
    kind: 'everyday',
    label: 'Everyday spending',
    amountCents: Math.max(0, facts.everydayCents),
    reason: 'What you usually spend between paydays beyond bills, cards included.',
  })
  return { bills, everyday }
}

const total = (lines: SplitLine[]) => lines.reduce((sum, one) => sum + one.amountCents, 0)

/** The paycheck split, in order; see the top of this file. */
export function splitPaycheck(facts: SplitFacts): PaycheckSplit {
  const { bills, everyday } = mustLines(facts)
  const minimums = facts.debts.reduce((sum, debt) => sum + debt.minimumDueCents, 0)
  const left = facts.paycheckCents - total(bills) - minimums - everyday.amountCents
  const paycheckCents = facts.paycheckCents
  if (left < 0) {
    const lines = [...bills, ...debtLines(facts.debts, new Map()), everyday]
    return { paycheckCents, lines, shortCents: -left }
  }

  const purse = new Purse(left)
  const held = new Map<string, number>()
  const asides = setAsideLines(facts, purse, held)
  const fund = facts.emergency
  const fundHeld = fund?.goalId ? (held.get(fund.goalId) ?? 0) : 0
  const starter = fund ? purse.take(fund.starterShortCents - fundHeld) : 0
  const extra = new Map<string, number>()
  for (const debt of avalancheOrder(facts.debts)) {
    extra.set(debt.accountId, purse.take(debt.paydownCents - debt.minimumDueCents))
  }
  const rest = fund ? purse.take(fund.shortCents - fundHeld - starter) : 0
  const saving = [
    ...asides,
    ...emergencyLine(fund?.goalId ?? null, starter, rest),
    ...goalLines(facts, purse, held),
  ]
  if (purse.left > 0) {
    const reason = 'Everything else is covered, so the rest can grow.'
    saving.push(
      line({
        kind: 'savings',
        label: 'Savings or investing',
        amountCents: purse.take(purse.left),
        reason,
      }),
    )
  }
  const debts = debtLines(facts.debts, extra)
  return { paycheckCents, lines: [...bills, ...debts, everyday, ...saving], shortCents: 0 }
}
