// The paycheck split's drill-down: the paycheck less each job's share, then
// every step with how far it has got since payday. Pure, like every drill in
// lib/drills.

import { SUGGESTIONS_ONLY } from '../../pages/plan/payday/playbookText'
import {
  carriedLabel,
  cardPlanWords,
  isOver,
  JOB_WORDS,
  jobTotals,
  linePrecision,
  lineReason,
  moneyToPlan,
  progressWords,
  type TrackedLine,
  type TrackedSplit,
} from '../../pages/plan/payday/splitText'
import type { DrillDown, DrillItem, MathTerm } from '../drill'
import type { MoneyTone } from '../money'

/** How the drill writes money and dates, and the days left until payday. */
export interface SplitWords {
  money: (cents: number) => string
  exact: (cents: number) => string
  date: (iso: string) => string
  days: number
}

/** Green once done, amber when essentials or fun money ran past its limit. */
function stepTone(line: TrackedLine): MoneyTone {
  if (line.done) return 'in'
  return isOver(line) ? 'warn' : 'neutral'
}

/** One line of the split: its name, how far it has got, and why. */
function stepRow(line: TrackedLine, index: number, words: SplitWords): DrillItem {
  const progress = progressWords(line, words, words.days)
  const reason = lineReason(line, words.date, words)
  return {
    key: `${line.kind}-${index}`,
    label: line.label,
    detail: progress ? `${progress}. ${reason}` : reason,
    value: { cents: line.amountCents, tone: stepTone(line), precision: linePrecision(line) },
  }
}

/** The paycheck, plus the cash already in checking or less what it is overdrawn. */
function moneyTerms(split: TrackedSplit): MathTerm[] {
  const paycheck: MathTerm = {
    label: 'Paycheck',
    value: { cents: split.paycheckCents, tone: 'in' },
  }
  if (split.carriedCents === 0) return [paycheck]
  const op = split.carriedCents > 0 ? 'plus' : 'minus'
  const carried = { cents: Math.abs(split.carriedCents) }
  return [paycheck, { label: carriedLabel(split.carriedCents), value: carried, op }]
}

/** The money to plan less each job's share, which leaves nothing without a job. */
function jobTerms(split: TrackedSplit): MathTerm[] {
  return [
    ...moneyTerms(split),
    ...jobTotals(split).map((total): MathTerm => ({
      label: JOB_WORDS[total.job].toLowerCase(),
      value: { cents: total.cents },
      op: 'minus',
    })),
  ]
}

/**
 * When the musts outrun the money to plan the split gives them all of it, so
 * the math runs the other way: what the musts need, less the money to plan,
 * is how far short it falls.
 */
function shortTerms(split: TrackedSplit): MathTerm[] {
  const money = moneyToPlan(split)
  return [
    { label: 'Bills, minimums and essentials', value: { cents: money + split.shortCents } },
    { label: 'money to plan', value: { cents: money, tone: 'in' }, op: 'minus' },
  ]
}

/** Every dollar to plan given a job, and how far each step has got. */
export function splitDrill(split: TrackedSplit, words: SplitWords): DrillDown {
  const { date } = words
  const short = split.shortCents > 0
  return {
    title: "Every dollar's job",
    subtitle: `${date(split.periodStart)} until payday ${date(split.nextPayday)}. ${SUGGESTIONS_ONLY}`,
    figure: { cents: moneyToPlan(split), tone: 'in' },
    math: {
      terms: short ? shortTerms(split) : jobTerms(split),
      result: short
        ? { label: 'Short by', value: { cents: split.shortCents, tone: 'warn' } }
        : { label: 'Left without a job', value: { cents: 0 } },
      note: `Bills, card minimums and essentials come first, then fun money and what your budget sets aside. ${cardPlanWords(split.cardPlan)} After that come the rest of the emergency fund and your goals, and whatever is left goes to savings. The amounts are kept as they stood on payday, so they hold still while you follow them.`,
    },
    items: {
      title: 'Step by step',
      rows: split.lines.map((line, index) => stepRow(line, index, words)),
    },
  }
}
